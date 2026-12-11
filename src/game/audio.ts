import { SoundtrackEngine } from './music';
import type { AudioSettings, MusicTrackId } from './types';

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  musicVolume: 0.65,
  musicMuted: false,
  sfxVolume: 0.8,
  sfxMuted: false,
};

// 6-speed performance gearbox shift boundaries across normalized speedRatio (0..1.55)
const GEAR_THRESHOLDS = [0.0, 0.22, 0.42, 0.62, 0.84, 1.08, 1.6];

function makeEngineSaturationCurve(): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    // Asymmetric warm exhaust/cylinder compression saturation
    curve[i] = Math.tanh((x + 0.14 * x * x) * 2.2);
  }
  return curve;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private settings: AudioSettings;

  // Realistic multi-layered V6/V8 engine graph
  private engineSubOsc: OscillatorNode | null = null;
  private engineMainOsc: OscillatorNode | null = null;
  private engineBank2Osc: OscillatorNode | null = null;
  private engineHarmOsc: OscillatorNode | null = null;
  private engineLfo: OscillatorNode | null = null;
  private engineLfoGain: GainNode | null = null;
  private engineExhaustFilter: BiquadFilterNode | null = null;
  private engineIntakeFilter: BiquadFilterNode | null = null;
  private engineIntakeGain: GainNode | null = null;
  private engineMasterGain: GainNode | null = null;

  // Tire-on-asphalt & highway wind noise
  private roadNoiseSource: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Subtle turbocharger spool whine
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private engineRunning = false;
  private currentGear = 1;
  private smoothedRpm = 2400;
  private shiftDipUntil = 0;

  // Police siren
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenActive = false;

  // Rain ambience
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainIntensity = 0;

  private soundtrack = new SoundtrackEngine();

  constructor(initialSettings: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
    this.settings = { ...initialSettings };
    this.soundtrack.setVolume(this.settings.musicVolume);
    this.soundtrack.setMuted(this.settings.musicMuted);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.sfxBus) {
      const bus = this.ctx.createGain();
      bus.gain.value = this.getEffectiveSfxGain();
      bus.connect(this.ctx.destination);
      this.sfxBus = bus;
    }
    return this.ctx;
  }

  private getSfxOut(): AudioNode | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return null;
    return this.sfxBus;
  }

  private getEffectiveSfxGain(): number {
    if (this.settings.sfxMuted || this.settings.sfxVolume <= 0.001) {
      return 0.0001;
    }
    return Math.max(0.0001, Math.min(1, this.settings.sfxVolume));
  }

  private isSfxAudible(): boolean {
    return !this.settings.sfxMuted && this.settings.sfxVolume > 0.001;
  }

  public setAudioSettings(next: AudioSettings): void {
    this.settings = {
      musicVolume: Math.max(0, Math.min(1, next.musicVolume)),
      musicMuted: next.musicMuted,
      sfxVolume: Math.max(0, Math.min(1, next.sfxVolume)),
      sfxMuted: next.sfxMuted,
    };

    this.soundtrack.setVolume(this.settings.musicVolume);
    this.soundtrack.setMuted(this.settings.musicMuted);

    if (this.ctx && this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.getEffectiveSfxGain(), this.ctx.currentTime, 0.04);
    }
  }

  public getAudioSettings(): AudioSettings {
    return { ...this.settings };
  }

  public startMusic(track: MusicTrackId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.soundtrack.setVolume(this.settings.musicVolume);
    this.soundtrack.setMuted(this.settings.musicMuted);
    this.soundtrack.start(ctx, track);
  }

  public setMusicTrack(track: MusicTrackId, startIfStopped = false): void {
    this.soundtrack.setTrack(track);
    if (startIfStopped) {
      const ctx = this.ensureContext();
      if (ctx) {
        this.soundtrack.setVolume(this.settings.musicVolume);
        this.soundtrack.setMuted(this.settings.musicMuted);
        this.soundtrack.start(ctx, track);
      }
    }
  }

  public setMusicPaused(paused: boolean): void {
    this.soundtrack.setPaused(paused);
  }

  public stopMusic(): void {
    this.soundtrack.stop();
  }

  public startEngine(): void {
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    this.engineRunning = true;
    this.currentGear = 1;
    this.smoothedRpm = 2400;
    this.shiftDipUntil = 0;

    if (!this.engineMainOsc || !this.engineMasterGain) {
      const preMix = ctx.createGain();
      preMix.gain.value = 0.55;

      // 4-voice V6/V8 cylinder firing core
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.value = 34;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.62;

      const mainOsc = ctx.createOscillator();
      mainOsc.type = 'sawtooth';
      mainOsc.frequency.value = 68;
      const mainGain = ctx.createGain();
      mainGain.gain.value = 0.44;

      // Slight detune on second cylinder bank for throaty V-engine beat
      const bank2Osc = ctx.createOscillator();
      bank2Osc.type = 'sawtooth';
      bank2Osc.frequency.value = 68.5;
      const bank2Gain = ctx.createGain();
      bank2Gain.gain.value = 0.36;

      // 3rd-order intake harmonic
      const harmOsc = ctx.createOscillator();
      harmOsc.type = 'triangle';
      harmOsc.frequency.value = 102;
      const harmGain = ctx.createGain();
      harmGain.gain.value = 0.24;

      // Subtle mechanical combustion flutter LFO
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 18;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 2.4;
      lfo.connect(lfoGain);
      lfoGain.connect(mainOsc.frequency);
      lfoGain.connect(bank2Osc.frequency);

      // Warm exhaust saturation
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeEngineSaturationCurve();
      shaper.oversample = '2x';

      // Exhaust muffler lowpass + chesty low-mid body
      const exhaustFilter = ctx.createBiquadFilter();
      exhaustFilter.type = 'lowpass';
      exhaustFilter.frequency.value = 240;
      exhaustFilter.Q.value = 1.45;

      const exhaustWarmth = ctx.createBiquadFilter();
      exhaustWarmth.type = 'peaking';
      exhaustWarmth.frequency.value = 115;
      exhaustWarmth.Q.value = 1.1;
      exhaustWarmth.gain.value = 5;

      // Parallel intake & tailpipe bark path (opens under boost/high RPM)
      const intakeFilter = ctx.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.value = 520;
      intakeFilter.Q.value = 1.7;

      const intakeGain = ctx.createGain();
      intakeGain.gain.value = 0.14;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.0001;

      subOsc.connect(subGain);
      mainOsc.connect(mainGain);
      bank2Osc.connect(bank2Gain);
      harmOsc.connect(harmGain);

      subGain.connect(preMix);
      mainGain.connect(preMix);
      bank2Gain.connect(preMix);
      harmGain.connect(preMix);

      preMix.connect(shaper);
      shaper.connect(exhaustFilter);
      exhaustFilter.connect(exhaustWarmth);
      exhaustWarmth.connect(masterGain);

      shaper.connect(intakeFilter);
      intakeFilter.connect(intakeGain);
      intakeGain.connect(masterGain);

      masterGain.connect(sfxOut);

      // Speed-reactive tire-on-asphalt + highway wind noise (2.5s seamless brown/pink buffer)
      const roadLen = Math.floor(ctx.sampleRate * 2.5);
      const roadBuf = ctx.createBuffer(1, roadLen, ctx.sampleRate);
      const roadData = roadBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < roadLen; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.996 * b0 + w * 0.035;
        b1 = 0.98 * b1 + w * 0.045;
        b2 = 0.92 * b2 + w * 0.06;
        roadData[i] = (b0 + b1 + b2) * 1.15;
      }

      const roadSrc = ctx.createBufferSource();
      roadSrc.buffer = roadBuf;
      roadSrc.loop = true;

      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 340;
      tireFilter.Q.value = 0.7;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0.0001;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 1150;
      windFilter.Q.value = 0.55;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.0001;

      roadSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(sfxOut);

      roadSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(sfxOut);

      // Subtle airy turbocharger spool (only audible under boost / nitro)
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 1750;
      const turboFilter = ctx.createBiquadFilter();
      turboFilter.type = 'bandpass';
      turboFilter.frequency.value = 2400;
      turboFilter.Q.value = 1.8;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0.0001;

      turboOsc.connect(turboFilter);
      turboFilter.connect(turboGain);
      turboGain.connect(sfxOut);

      subOsc.start();
      mainOsc.start();
      bank2Osc.start();
      harmOsc.start();
      lfo.start();
      roadSrc.start();
      turboOsc.start();

      this.engineSubOsc = subOsc;
      this.engineMainOsc = mainOsc;
      this.engineBank2Osc = bank2Osc;
      this.engineHarmOsc = harmOsc;
      this.engineLfo = lfo;
      this.engineLfoGain = lfoGain;
      this.engineExhaustFilter = exhaustFilter;
      this.engineIntakeFilter = intakeFilter;
      this.engineIntakeGain = intakeGain;
      this.engineMasterGain = masterGain;

      this.roadNoiseSource = roadSrc;
      this.tireFilter = tireFilter;
      this.tireGain = tireGain;
      this.windFilter = windFilter;
      this.windGain = windGain;

      this.turboOsc = turboOsc;
      this.turboGain = turboGain;
    }

    const now = ctx.currentTime;
    this.engineMasterGain.gain.setTargetAtTime(0.085, now, 0.09);
    if (this.tireGain) {
      this.tireGain.gain.setTargetAtTime(0.032, now, 0.12);
    }
  }

  private playGearShiftBurble(): void {
    if (!this.isSfxAudible() || !this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Brief warm exhaust pop/crack on upshift
    const len = Math.floor(ctx.sampleRate * 0.07);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 210;
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now);
  }

  public updateEngine(speedRatio: number, boosting: boolean, nitroActive = false): void {
    if (
      !this.ctx ||
      !this.engineRunning ||
      !this.engineSubOsc ||
      !this.engineMainOsc ||
      !this.engineBank2Osc ||
      !this.engineHarmOsc ||
      !this.engineExhaustFilter ||
      !this.engineIntakeFilter ||
      !this.engineIntakeGain ||
      !this.engineMasterGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.55, speedRatio));

    // Determine target gear (1..6) with hysteresis so it doesn't chatter on gear boundaries
    let targetGear = this.currentGear;
    while (targetGear < 6 && clamped > GEAR_THRESHOLDS[targetGear] + 0.03) {
      targetGear++;
    }
    while (targetGear > 1 && clamped < GEAR_THRESHOLDS[targetGear - 1] - 0.045) {
      targetGear--;
    }

    if (targetGear > this.currentGear) {
      this.currentGear = targetGear;
      this.shiftDipUntil = now + 0.085;
      this.playGearShiftBurble();
    } else if (targetGear < this.currentGear) {
      this.currentGear = targetGear;
    }

    const gearMin = GEAR_THRESHOLDS[this.currentGear - 1];
    const gearMax = GEAR_THRESHOLDS[this.currentGear];
    const inGearFrac = Math.max(0, Math.min(1.15, (clamped - gearMin) / Math.max(0.08, gearMax - gearMin)));

    // Realistic sports-car RPM sweep inside each gear (2,500 -> 6,900 RPM; higher on boost/nitro)
    const minRpm = 2300 + (this.currentGear - 1) * 280;
    const maxRpm = 6500 + (boosting ? 450 : 0) + (nitroActive ? 950 : 0);
    const targetRpm = minRpm + inGearFrac * (maxRpm - minRpm);

    // Smooth RPM glide (faster on upshift drop, slightly more responsive under boost)
    const isShifting = now < this.shiftDipUntil;
    this.smoothedRpm += (targetRpm - this.smoothedRpm) * (isShifting ? 0.35 : 0.18);
    const rpmNorm = Math.max(0, Math.min(1.25, (this.smoothedRpm - 2000) / 5500));

    // 6-cylinder firing fundamental: 3 firings per 2 rev => rpm/60 * 1.5
    const firingHz = Math.max(42, (this.smoothedRpm / 60) * 1.45);
    const loadFactor = (boosting ? 0.35 : 0) + (nitroActive ? 0.65 : 0);

    this.engineSubOsc.frequency.setTargetAtTime(firingHz * 0.5, now, 0.035);
    this.engineMainOsc.frequency.setTargetAtTime(firingHz, now, 0.035);
    // Slight 0.7% bank-2 detune creates organic throaty V-engine texture
    this.engineBank2Osc.frequency.setTargetAtTime(firingHz * 1.007, now, 0.035);
    this.engineHarmOsc.frequency.setTargetAtTime(firingHz * 1.5, now, 0.035);

    if (this.engineLfo && this.engineLfoGain) {
      this.engineLfo.frequency.setTargetAtTime(14 + rpmNorm * 22, now, 0.06);
      this.engineLfoGain.gain.setTargetAtTime(1.8 + rpmNorm * 2.8, now, 0.06);
    }

    // Open exhaust & intake filters with RPM + throttle load
    const exhaustCutoff = 190 + rpmNorm * 410 + loadFactor * 240;
    const intakeFreq = 420 + rpmNorm * 680 + loadFactor * 380;
    this.engineExhaustFilter.frequency.setTargetAtTime(exhaustCutoff, now, 0.045);
    this.engineIntakeFilter.frequency.setTargetAtTime(intakeFreq, now, 0.045);
    this.engineIntakeGain.gain.setTargetAtTime(
      isShifting ? 0.05 : 0.14 + rpmNorm * 0.18 + loadFactor * 0.16,
      now,
      0.04
    );

    const engineVol = isShifting
      ? 0.048
      : 0.075 + rpmNorm * 0.032 + (boosting ? 0.015 : 0) + (nitroActive ? 0.025 : 0);
    this.engineMasterGain.gain.setTargetAtTime(engineVol, now, 0.04);

    // Update tire-on-asphalt & aerodynamic wind layers
    if (this.tireFilter && this.tireGain && this.windFilter && this.windGain) {
      const roadNorm = Math.max(0, Math.min(1.4, clamped));
      this.tireFilter.frequency.setTargetAtTime(270 + roadNorm * 260, now, 0.08);
      this.tireGain.gain.setTargetAtTime(0.025 + roadNorm * 0.045, now, 0.08);

      this.windFilter.frequency.setTargetAtTime(950 + roadNorm * 850 + (nitroActive ? 450 : 0), now, 0.09);
      this.windGain.gain.setTargetAtTime(
        Math.max(0.0001, (roadNorm - 0.18) * 0.032 + (nitroActive ? 0.038 : 0)),
        now,
        0.09
      );
    }

    // Subtle turbo spool whine when accelerating hard or on Nitro
    if (this.turboOsc && this.turboGain) {
      const turboPitch = 1650 + rpmNorm * 1450 + (nitroActive ? 950 : 0);
      this.turboOsc.frequency.setTargetAtTime(turboPitch, now, 0.07);
      const turboVol = nitroActive ? 0.014 : boosting ? 0.0065 : 0.0001;
      this.turboGain.gain.setTargetAtTime(turboVol, now, 0.07);
    }
  }

  public updateSiren(active: boolean, proximity: number, phase: number): void {
    this.sirenActive = active;
    if (!active) {
      if (this.sirenGain && this.ctx) {
        this.sirenGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
      return;
    }

    const ctx = this.ctx;
    const sfxOut = this.sfxBus;
    if (!ctx || !sfxOut) return;

    if (!this.sirenOsc || !this.sirenGain) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 640;
      filter.type = 'bandpass';
      filter.frequency.value = 780;
      filter.Q.value = 1.6;
      gain.gain.value = 0.0001;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfxOut);
      osc.start();

      this.sirenOsc = osc;
      this.sirenGain = gain;
    }

    const now = ctx.currentTime;
    const hiLo = Math.sin(phase * 5.2) > 0 ? 810 : 620;
    this.sirenOsc.frequency.setTargetAtTime(hiLo, now, 0.03);
    const vol = !this.engineRunning ? 0.0001 : 0.009 + Math.max(0, Math.min(1, proximity)) * 0.024;
    this.sirenGain.gain.setTargetAtTime(vol, now, 0.06);
  }

  public updateRain(intensity: number): void {
    this.rainIntensity = Math.max(0, Math.min(1, intensity));
    const ctx = this.ctx;
    const sfxOut = this.sfxBus;
    if (!ctx || !sfxOut) return;

    if (this.rainIntensity > 0.02 && !this.rainSource) {
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.08) * 1.4;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1650;
      filter.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(sfxOut);
      source.start();

      this.rainSource = source;
      this.rainGain = gain;
    }

    if (this.rainGain) {
      const target =
        !this.engineRunning || this.rainIntensity <= 0.01 ? 0.0001 : this.rainIntensity * 0.062;
      this.rainGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
    }
  }

  public playThunder(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const dur = 1.1;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.3);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(sfxOut);
    src.start(now);
  }

  public stopEngine(): void {
    this.engineRunning = false;
    this.sirenActive = false;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      for (const node of [
        this.engineMasterGain,
        this.tireGain,
        this.windGain,
        this.turboGain,
        this.sirenGain,
        this.rainGain,
      ]) {
        if (node) {
          node.gain.setTargetAtTime(0.0001, now, 0.06);
        }
      }
    }
  }

  public playStart(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    // Brief starter rev ignition blip
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.34);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.34);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playNearMiss(combo: number): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const pitchBoost = Math.min(combo - 1, 5) * 55;
    const f1 = 480 + pitchBoost;
    const f2 = 720 + pitchBoost * 1.2;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.exponentialRampToValueAtTime(f2, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playPickup(kind: 'oil' | 'rocket' | 'health' | 'nitro'): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const freqs =
      kind === 'health'
        ? [523.25, 659.25, 1046.5]
        : kind === 'nitro'
          ? [659.25, 987.77, 1318.5]
          : kind === 'rocket'
            ? [587.33, 880]
            : [440, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.052);
      gain.gain.setValueAtTime(0.001, now + idx * 0.052);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.052 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.052 + 0.14);
      osc.connect(gain);
      gain.connect(sfxOut);
      osc.start(now + idx * 0.052);
      osc.stop(now + idx * 0.052 + 0.16);
    });
  }

  public playNitro(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;

    // Deep exhaust afterburner roar + turbine ignition sweep
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.34);
    const oscFilter = ctx.createBiquadFilter();
    oscFilter.type = 'bandpass';
    oscFilter.frequency.setValueAtTime(520, now);
    oscFilter.frequency.exponentialRampToValueAtTime(1850, now + 0.35);
    oscFilter.Q.value = 1.4;
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.44);

    // Afterburner whoosh noise burst
    const dur = 0.45;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.1);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = 1250;
    nFilter.Q.value = 0.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.exponentialRampToValueAtTime(0.16, now + 0.04);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(sfxOut);
    noise.start(now);
  }

  public playDamageHit(damage: number): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const heavy = damage >= 30;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(heavy ? 150 : 195, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.19);
    gain.gain.setValueAtTime(heavy ? 0.2 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    osc.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.22);

    const len = Math.floor(ctx.sampleRate * 0.18);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = heavy ? 620 : 880;
    filter.Q.value = 1.1;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.18 : 0.14, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(sfxOut);
    noise.start(now);
  }

  public playRocketLaunch(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.16);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 950;
    filter.Q.value = 1.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playOilDrop(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.18);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playExplosion(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.3);
    oscGain.gain.setValueAtTime(0.24, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    osc.connect(oscGain);
    oscGain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.36);

    const bufferSize = Math.floor(ctx.sampleRate * 0.34);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.32);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(sfxOut);
    noise.start(now);
  }

  public playSpinOut(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.36);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1050;
    filter.Q.value = 3.0;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playJumpLaunch(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.26);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playLanding(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playCrash(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;

    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(145, now);
    thudOsc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    thudGain.gain.setValueAtTime(0.24, now);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    thudOsc.connect(thudGain);
    thudGain.connect(sfxOut);
    thudOsc.start(now);
    thudOsc.stop(now + 0.34);

    const bufferSize = Math.floor(ctx.sampleRate * 0.32);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.4);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.3);
    filter.Q.value = 0.9;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.22, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(sfxOut);
    noise.start(now);
  }

  public playChallengeAlert(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const freqs = [440, 554.37, 659.25, 880];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1600;

      gain.gain.setValueAtTime(0.001, now + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.085 + 0.22);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfxOut);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.25);
    });
  }

  public playMeteorImpact(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.42);
    oscGain.gain.setValueAtTime(0.28, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(oscGain);
    oscGain.connect(sfxOut);
    osc.start(now);
    osc.stop(now + 0.48);

    const len = Math.floor(ctx.sampleRate * 0.46);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.35);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.44);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.24, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(sfxOut);
    noise.start(now);
  }

  public playArmyShot(): void {
    if (!this.isSfxAudible()) return;
    const ctx = this.ensureContext();
    const sfxOut = this.getSfxOut();
    if (!ctx || !sfxOut) return;

    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.09);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1450;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(sfxOut);
    noise.start(now);
  }

  public dispose(): void {
    this.stopEngine();
    this.soundtrack.dispose();
    for (const node of [
      this.engineSubOsc,
      this.engineMainOsc,
      this.engineBank2Osc,
      this.engineHarmOsc,
      this.engineLfo,
      this.roadNoiseSource,
      this.turboOsc,
      this.sirenOsc,
      this.rainSource,
    ]) {
      if (node) {
        try {
          node.stop();
        } catch {
          // ignore
        }
        node.disconnect();
      }
    }
    this.engineSubOsc = null;
    this.engineMainOsc = null;
    this.engineBank2Osc = null;
    this.engineHarmOsc = null;
    this.engineLfo = null;
    this.roadNoiseSource = null;
    this.turboOsc = null;
    this.sirenOsc = null;
    this.rainSource = null;
    this.sfxBus = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
