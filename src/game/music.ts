import type { MusicTrackId } from './types';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Warm tube-amp asymmetric overdrive curve (smooth, crunchy, non-fatiguing — zero harsh digital clipping).
 */
function makeTubeDriveCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    // Soft hyperbolic tangent tube saturation with gentle even-harmonic asymmetry
    curve[i] = Math.tanh((x + 0.08 * x * x) * drive);
  }
  return curve;
}

/**
 * Short live-arena room ambience impulse for drums & guitars so the mix feels alive and warm.
 */
function makeLiveRoomImpulse(ctx: AudioContext): AudioBuffer {
  const dur = 0.24;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const decay = Math.pow(1 - t, 2.8);
      data[i] = (Math.random() * 2 - 1) * decay * 0.45;
    }
  }
  return buf;
}

// =============================================================================
// 128-STEP (8-BAR) ARRANGEMENTS — ALL FAST LIVE SPEED-METAL / NWOBHM STYLE
// Warm mid-register guitars, galloping Steve Harris bass, live arena drum fills!
// =============================================================================

// === TRACK 1: QUICK OR DEAD (186 BPM, E minor — Live Speed-Metal Thrash) ===
// Inspired by fast live Iron Maiden ("Be Quick or Be Dead" live energy):
// Bars 0-3 (Verse thrash): E5 -> G5/F#5 -> E5 -> C5/D5 chromatic drive
// Bars 4-7 (Chorus gallop & twin-guitar hook): C5 -> D5 -> E5 -> B5 turnaround
const QUICK_RIFF_ROOTS = [40, 40, 40, 43, 36, 38, 40, 35]; // E2, E2, E2, G2, C2, D2, E2, B1
const QUICK_THRASH_NOTES: readonly (readonly number[])[] = [
  // Bar 0: fast E-pedal thrash (E2=40, G2=43, A2=45, Bb2=46)
  [40, 40, 43, 40, 45, 40, 46, 45, 40, 40, 43, 40, 45, 43, 42, 40],
  // Bar 1: relentless chug + power accent
  [40, 40, 43, 40, 47, 45, 43, 40, 40, 40, 45, 43, 42, 40, 38, 40],
  // Bar 2: repeat drive with upper turnaround
  [40, 40, 43, 40, 45, 40, 46, 45, 40, 40, 47, 45, 43, 42, 40, 43],
  // Bar 3: climbing G -> A -> B tension bar
  [43, 43, 43, 45, 45, 45, 47, 47, 45, 43, 42, 40, 38, 38, 35, 38],
  // Bar 4: Chorus C5 gallop
  [36, 36, 36, 43, 36, 36, 36, 40, 36, 36, 36, 43, 36, 38, 40, 43],
  // Bar 5: Chorus D5 gallop
  [38, 38, 38, 45, 38, 38, 38, 42, 38, 38, 38, 45, 38, 40, 42, 45],
  // Bar 6: Chorus E5 roar
  [40, 40, 40, 47, 40, 40, 40, 43, 40, 40, 40, 47, 45, 43, 42, 40],
  // Bar 7: B5 live turnaround + drum break
  [35, 35, 35, 42, 35, 35, 35, 38, 35, 38, 40, 42, 43, 42, 40, 38],
];

// Warm mid-fretboard twin-guitar harmonized melody (MIDI 64..76 = E4..E5 — never shrill!)
const QUICK_TWIN_LEAD: Record<number, { midi: number; harmony: number; steps: number }> = {
  // Bars 0-3: Punchy riff call-and-response licks
  0: { midi: 64, harmony: 67, steps: 2 },
  4: { midi: 67, harmony: 71, steps: 2 },
  6: { midi: 69, harmony: 72, steps: 2 },
  8: { midi: 67, harmony: 71, steps: 2 },
  10: { midi: 66, harmony: 69, steps: 2 },
  12: { midi: 64, harmony: 67, steps: 4 },
  24: { midi: 71, harmony: 74, steps: 2 },
  26: { midi: 69, harmony: 72, steps: 2 },
  28: { midi: 67, harmony: 71, steps: 2 },
  30: { midi: 66, harmony: 69, steps: 2 },
  32: { midi: 64, harmony: 67, steps: 2 },
  36: { midi: 67, harmony: 71, steps: 2 },
  38: { midi: 70, harmony: 73, steps: 2 },
  40: { midi: 69, harmony: 72, steps: 2 },
  42: { midi: 67, harmony: 71, steps: 2 },
  48: { midi: 67, harmony: 71, steps: 3 },
  51: { midi: 69, harmony: 72, steps: 3 },
  54: { midi: 71, harmony: 74, steps: 4 },
  58: { midi: 69, harmony: 72, steps: 2 },
  60: { midi: 67, harmony: 71, steps: 4 },
  // Bars 4-7: Soaring chorus twin-guitar anthem
  64: { midi: 72, harmony: 76, steps: 4 },
  68: { midi: 71, harmony: 74, steps: 2 },
  70: { midi: 67, harmony: 71, steps: 2 },
  72: { midi: 72, harmony: 76, steps: 4 },
  76: { midi: 71, harmony: 74, steps: 4 },
  80: { midi: 74, harmony: 78, steps: 4 },
  84: { midi: 72, harmony: 76, steps: 2 },
  86: { midi: 71, harmony: 74, steps: 2 },
  88: { midi: 69, harmony: 72, steps: 4 },
  92: { midi: 71, harmony: 74, steps: 4 },
  96: { midi: 76, harmony: 79, steps: 4 },
  100: { midi: 74, harmony: 78, steps: 2 },
  102: { midi: 71, harmony: 74, steps: 2 },
  104: { midi: 72, harmony: 76, steps: 4 },
  108: { midi: 71, harmony: 74, steps: 4 },
  112: { midi: 71, harmony: 75, steps: 4 },
  116: { midi: 69, harmony: 72, steps: 2 },
  118: { midi: 67, harmony: 71, steps: 2 },
  120: { midi: 66, harmony: 71, steps: 4 },
  124: { midi: 67, harmony: 71, steps: 4 },
};

// === TRACK 2: IRON GALLOP (172 BPM, D minor — Classic Galloping Arena Metal) ===
// Bars 0-7: Dm -> Bb -> C -> Dm -> Bb -> C -> Gm -> A5
const GALLOP_ROOTS = [38, 34, 36, 38, 34, 36, 31, 33]; // D2, Bb1, C2, D2, Bb1, C2, G1, A1
const GALLOP_HITS = new Set([0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15]); // Classic 16th gallop: DUM - da-da
const GALLOP_TWIN_LEAD: Record<number, { midi: number; harmony: number; steps: number }> = {
  0: { midi: 62, harmony: 65, steps: 3 },
  3: { midi: 65, harmony: 69, steps: 3 },
  6: { midi: 69, harmony: 72, steps: 2 },
  8: { midi: 67, harmony: 70, steps: 4 },
  12: { midi: 65, harmony: 69, steps: 4 },
  16: { midi: 70, harmony: 74, steps: 4 },
  20: { midi: 69, harmony: 72, steps: 2 },
  22: { midi: 65, harmony: 69, steps: 2 },
  24: { midi: 67, harmony: 70, steps: 4 },
  28: { midi: 65, harmony: 69, steps: 4 },
  32: { midi: 67, harmony: 70, steps: 3 },
  35: { midi: 69, harmony: 72, steps: 3 },
  38: { midi: 72, harmony: 76, steps: 2 },
  40: { midi: 70, harmony: 74, steps: 4 },
  44: { midi: 69, harmony: 72, steps: 4 },
  48: { midi: 74, harmony: 77, steps: 6 },
  54: { midi: 72, harmony: 76, steps: 2 },
  56: { midi: 69, harmony: 72, steps: 4 },
  60: { midi: 65, harmony: 69, steps: 4 },
  // Second half harmony variation
  64: { midi: 70, harmony: 74, steps: 3 },
  67: { midi: 74, harmony: 77, steps: 3 },
  70: { midi: 72, harmony: 76, steps: 2 },
  72: { midi: 70, harmony: 74, steps: 4 },
  76: { midi: 69, harmony: 72, steps: 4 },
  80: { midi: 72, harmony: 76, steps: 3 },
  83: { midi: 74, harmony: 77, steps: 3 },
  86: { midi: 76, harmony: 79, steps: 2 },
  88: { midi: 74, harmony: 77, steps: 4 },
  92: { midi: 72, harmony: 76, steps: 4 },
  96: { midi: 70, harmony: 74, steps: 4 },
  100: { midi: 69, harmony: 72, steps: 4 },
  104: { midi: 67, harmony: 70, steps: 4 },
  108: { midi: 65, harmony: 69, steps: 4 },
  112: { midi: 69, harmony: 73, steps: 4 },
  116: { midi: 67, harmony: 70, steps: 2 },
  118: { midi: 65, harmony: 69, steps: 2 },
  120: { midi: 64, harmony: 69, steps: 4 },
  124: { midi: 61, harmony: 64, steps: 4 },
};

// === TRACK 3: MIDNIGHT RIOT (180 BPM, F# minor — Fast Live Hard-Rock Pursuit) ===
// Bars 0-7: F#m -> F#m -> D5 -> E5 -> F#m -> D5 -> B5 -> C#5
const RIOT_ROOTS = [42, 42, 38, 40, 42, 38, 35, 37]; // F#2, F#2, D2, E2, F#2, D2, B1, C#2
const RIOT_ACCENTS = new Set([0, 3, 6, 8, 10, 12, 14]);
const RIOT_TWIN_LEAD: Record<number, { midi: number; harmony: number; steps: number }> = {
  0: { midi: 66, harmony: 69, steps: 2 },
  2: { midi: 69, harmony: 73, steps: 2 },
  4: { midi: 73, harmony: 76, steps: 4 },
  8: { midi: 71, harmony: 74, steps: 2 },
  10: { midi: 69, harmony: 73, steps: 2 },
  12: { midi: 66, harmony: 69, steps: 4 },
  16: { midi: 66, harmony: 69, steps: 2 },
  18: { midi: 69, harmony: 73, steps: 2 },
  20: { midi: 74, harmony: 78, steps: 4 },
  24: { midi: 73, harmony: 76, steps: 4 },
  28: { midi: 71, harmony: 74, steps: 4 },
  32: { midi: 74, harmony: 78, steps: 4 },
  36: { midi: 73, harmony: 76, steps: 2 },
  38: { midi: 71, harmony: 74, steps: 2 },
  40: { midi: 69, harmony: 73, steps: 4 },
  44: { midi: 66, harmony: 69, steps: 4 },
  48: { midi: 71, harmony: 76, steps: 4 },
  52: { midi: 73, harmony: 76, steps: 2 },
  54: { midi: 71, harmony: 74, steps: 2 },
  56: { midi: 68, harmony: 71, steps: 4 },
  60: { midi: 71, harmony: 74, steps: 4 },
  // Second half climbing intensity
  64: { midi: 73, harmony: 76, steps: 3 },
  67: { midi: 74, harmony: 78, steps: 3 },
  70: { midi: 76, harmony: 79, steps: 2 },
  72: { midi: 73, harmony: 76, steps: 4 },
  76: { midi: 69, harmony: 73, steps: 4 },
  80: { midi: 74, harmony: 78, steps: 3 },
  83: { midi: 73, harmony: 76, steps: 3 },
  86: { midi: 71, harmony: 74, steps: 2 },
  88: { midi: 69, harmony: 73, steps: 4 },
  92: { midi: 71, harmony: 74, steps: 4 },
  96: { midi: 71, harmony: 74, steps: 4 },
  100: { midi: 69, harmony: 73, steps: 2 },
  102: { midi: 66, harmony: 69, steps: 2 },
  104: { midi: 71, harmony: 74, steps: 4 },
  108: { midi: 69, harmony: 73, steps: 4 },
  112: { midi: 73, harmony: 77, steps: 4 },
  116: { midi: 71, harmony: 74, steps: 2 },
  118: { midi: 69, harmony: 73, steps: 2 },
  120: { midi: 68, harmony: 73, steps: 4 },
  124: { midi: 73, harmony: 77, steps: 4 },
};

const TRACK_BPM: Record<MusicTrackId, number> = {
  turbo_rock: 186,
  synthwave: 172,
  cyber_chase: 180,
};

export class SoundtrackEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private cabinetFilter: BiquadFilterNode | null = null;
  private roomSendGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private tubeCurve: Float32Array<ArrayBuffer> = makeTubeDriveCurve(3.4);
  private crunchCurve: Float32Array<ArrayBuffer> = makeTubeDriveCurve(5.2);

  private track: MusicTrackId = 'turbo_rock';
  private playing = false;
  private muted = false;
  private volume = 0.65;
  private paused = false;

  private stepIndex = 0;
  private nextStepTime = 0;
  private timerId: number | null = null;

  private ensureGraph(ctx: AudioContext): void {
    if (this.ctx === ctx && this.masterGain && this.cabinetFilter) return;

    this.ctx = ctx;

    // Warm speaker-cabinet smoothing filter (removes harsh digital fizz above ~3.2kHz!)
    const cabinet = ctx.createBiquadFilter();
    cabinet.type = 'lowpass';
    cabinet.frequency.value = this.paused ? 580 : 3400;
    cabinet.Q.value = 0.65;

    // Gentle warm low-mid presence shelf
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.value = 260;
    warmth.Q.value = 0.9;
    warmth.gain.value = 2.5;

    // Subtle live-arena room ambience parallel send
    const convolver = ctx.createConvolver();
    convolver.buffer = makeLiveRoomImpulse(ctx);
    const roomSend = ctx.createGain();
    roomSend.gain.value = 0.16;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4.5;
    comp.attack.value = 0.006;
    comp.release.value = 0.16;

    cabinet.connect(warmth);
    warmth.connect(gain);
    warmth.connect(roomSend);
    roomSend.connect(convolver);
    convolver.connect(gain);

    gain.connect(comp);
    comp.connect(ctx.destination);

    this.cabinetFilter = cabinet;
    this.roomSendGain = roomSend;
    this.masterGain = gain;

    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    this.updateMix();
  }

  public setTrack(track: MusicTrackId): void {
    if (this.track === track) return;
    this.track = track;
    this.stepIndex = this.stepIndex % 16;
  }

  public getTrack(): MusicTrackId {
    return this.track;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.updateMix();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateMix();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.updateMix();
  }

  private updateMix(): void {
    if (!this.ctx || !this.masterGain || !this.cabinetFilter) return;
    const now = this.ctx.currentTime;
    const effectiveVol = this.muted || !this.playing ? 0 : this.volume * (this.paused ? 0.11 : 0.34);
    this.masterGain.gain.setTargetAtTime(Math.max(0.0001, effectiveVol), now, 0.06);
    this.cabinetFilter.frequency.setTargetAtTime(this.paused ? 580 : 3400, now, 0.07);
    if (this.roomSendGain) {
      this.roomSendGain.gain.setTargetAtTime(this.paused ? 0.06 : 0.16, now, 0.08);
    }
  }

  public start(ctx: AudioContext, track?: MusicTrackId): void {
    if (track) this.track = track;
    this.ensureGraph(ctx);

    this.paused = false;
    if (!this.playing) {
      this.playing = true;
      this.stepIndex = 0;
      this.nextStepTime = ctx.currentTime + 0.05;
      if (this.timerId !== null) {
        window.clearInterval(this.timerId);
      }
      this.timerId = window.setInterval(() => this.scheduler(), 25);
    }
    this.updateMix();
  }

  public stop(): void {
    this.playing = false;
    this.paused = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.09);
    }
  }

  public dispose(): void {
    this.stop();
    this.masterGain = null;
    this.cabinetFilter = null;
    this.roomSendGain = null;
    this.noiseBuffer = null;
    this.ctx = null;
  }

  private scheduler(): void {
    if (!this.playing || !this.ctx) return;
    const lookAheadSec = 0.12;
    const now = this.ctx.currentTime;
    if (this.nextStepTime < now - 0.2) {
      this.nextStepTime = now + 0.03;
    }

    while (this.nextStepTime < now + lookAheadSec) {
      const bpm = TRACK_BPM[this.track];
      const stepDur = 60 / bpm / 4; // 16th-note duration
      this.scheduleStep(this.stepIndex, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % 128;
    }
  }

  private scheduleStep(step: number, time: number, stepDur: number): void {
    if (!this.ctx || !this.cabinetFilter || this.muted || this.volume <= 0.005) return;
    if (this.track === 'turbo_rock') {
      this.scheduleQuickOrDead(step, time, stepDur);
    } else if (this.track === 'synthwave') {
      this.scheduleIronGallop(step, time, stepDur);
    } else {
      this.scheduleMidnightRiot(step, time, stepDur);
    }
  }

  // =========================================================================
  // TRACK 1: QUICK OR DEAD (186 BPM Live Speed-Metal — "Be Quick or Be Dead" vibe)
  // =========================================================================
  private scheduleQuickOrDead(step: number, time: number, stepDur: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const isTurnaround = step >= 120;

    // Live fast punk-metal kick & double-kick bursts
    if (!isTurnaround) {
      if (s === 0 || s === 2 || s === 6 || s === 8 || s === 10 || s === 14) {
        this.playLiveKick(time, 0.44);
      }
      if (s === 4 || s === 12) {
        this.playLiveSnare(time, 0.28);
      }
      // Driving 8th-note ride/hi-hat + crash on bar starts
      if (s === 0 && (bar === 0 || bar === 4)) {
        this.playCymbal(time, 0.14, 0.36);
      } else if (s % 2 === 0) {
        this.playCymbal(time, 0.055, 0.055);
      }
    } else {
      // Energetic live tom/snare fill rolling back into bar 0!
      const fillIdx = step - 120;
      if (fillIdx % 2 === 0) {
        this.playLiveTom(time, 185 - fillIdx * 11, 0.28);
      } else {
        this.playLiveSnare(time, 0.22);
      }
      if (fillIdx === 0 || fillIdx === 4) {
        this.playLiveKick(time, 0.38);
      }
    }

    // Relentless fast picked thrash bass (Steve Harris gallop punch!)
    const riffNote = QUICK_THRASH_NOTES[bar][s];
    if (s % 2 === 0 || s === 3 || s === 11) {
      this.playGallopBass(time, midiToFreq(riffNote), stepDur * 1.45, 0.27);
    }

    // Warm tube-overdrive rhythm power chords (palm-muted chugs + open accents)
    const chordRoot = QUICK_RIFF_ROOTS[bar] + 12;
    if (s === 0 || s === 4 || s === 8 || s === 12) {
      this.playWarmPowerChord(time, chordRoot, stepDur * 2.1, 0.115, false);
    } else if (s % 2 === 0) {
      this.playWarmPowerChord(time, chordRoot, stepDur * 0.72, 0.075, true);
    }

    // Twin-guitar harmonized lead melody (bars 0-7)
    const lead = QUICK_TWIN_LEAD[step];
    if (lead) {
      this.playTwinGuitarLead(
        time,
        midiToFreq(lead.midi),
        midiToFreq(lead.harmony),
        stepDur * lead.steps * 0.94,
        0.105
      );
    }
  }

  // =========================================================================
  // TRACK 2: IRON GALLOP (172 BPM Classic Galloping Arena Metal)
  // =========================================================================
  private scheduleIronGallop(step: number, time: number, stepDur: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const isFill = step >= 122;

    if (!isFill) {
      // Signature Maiden gallop kick matching bass!
      if (s === 0 || s === 2 || s === 3 || s === 8 || s === 10 || s === 11) {
        this.playLiveKick(time, 0.42);
      }
      if (s === 4 || s === 12) {
        this.playLiveSnare(time, 0.27);
      }
      if (s === 0 && bar % 2 === 0) {
        this.playCymbal(time, 0.13, 0.34);
      } else if (s % 2 === 0) {
        this.playCymbal(time, 0.05, 0.05);
      }
    } else {
      const idx = step - 122;
      this.playLiveTom(time, 175 - idx * 14, 0.28);
    }

    const root = GALLOP_ROOTS[bar];
    if (GALLOP_HITS.has(s)) {
      const bassMidi = s === 14 || s === 15 ? root + 2 : root;
      this.playGallopBass(time, midiToFreq(bassMidi), stepDur * 1.15, 0.26);
      const isDownbeat = s % 4 === 0;
      this.playWarmPowerChord(time, root + 12, stepDur * (isDownbeat ? 1.8 : 0.75), isDownbeat ? 0.11 : 0.068, !isDownbeat);
    }

    const lead = GALLOP_TWIN_LEAD[step];
    if (lead) {
      this.playTwinGuitarLead(
        time,
        midiToFreq(lead.midi),
        midiToFreq(lead.harmony),
        stepDur * lead.steps * 0.94,
        0.105
      );
    }
  }

  // =========================================================================
  // TRACK 3: MIDNIGHT RIOT (180 BPM Fast Live Hard-Rock Pursuit)
  // =========================================================================
  private scheduleMidnightRiot(step: number, time: number, stepDur: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const isFill = step >= 122;

    if (!isFill) {
      if (s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || s === 14) {
        this.playLiveKick(time, 0.44);
      }
      if (s === 4 || s === 12) {
        this.playLiveSnare(time, 0.28);
      }
      if (s === 0 && (bar === 0 || bar === 4)) {
        this.playCymbal(time, 0.13, 0.34);
      } else if (s % 2 === 0) {
        this.playCymbal(time, 0.052, 0.05);
      }
    } else {
      const idx = step - 122;
      if (idx % 2 === 0) this.playLiveSnare(time, 0.25);
      else this.playLiveTom(time, 165 - idx * 12, 0.26);
    }

    const root = RIOT_ROOTS[bar];
    if (s % 2 === 0) {
      const bassNote = s === 14 ? root + 3 : root;
      this.playGallopBass(time, midiToFreq(bassNote), stepDur * 1.5, 0.27);
    }

    if (RIOT_ACCENTS.has(s)) {
      const open = s === 0 || s === 6 || s === 12;
      this.playWarmPowerChord(time, root + 12, stepDur * (open ? 1.85 : 0.78), open ? 0.115 : 0.072, !open);
    }

    const lead = RIOT_TWIN_LEAD[step];
    if (lead) {
      this.playTwinGuitarLead(
        time,
        midiToFreq(lead.midi),
        midiToFreq(lead.harmony),
        stepDur * lead.steps * 0.94,
        0.105
      );
    }
  }

  // =========================================================================
  // WARM LIVE-ROCK INSTRUMENT SYNTHESIS (Zero harsh digital buzz!)
  // =========================================================================
  private playLiveKick(time: number, volume: number): void {
    if (!this.ctx || !this.cabinetFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(138, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.075);

    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

    osc.connect(gain);
    gain.connect(this.cabinetFilter);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  private playLiveSnare(time: number, volume: number): void {
    if (!this.ctx || !this.cabinetFilter || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1650;
    filter.Q.value = 0.75;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(volume, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.cabinetFilter);
    src.start(time);
    src.stop(time + 0.14);

    // Warm acoustic snare shell thwack
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(205, time);
    osc.frequency.exponentialRampToValueAtTime(125, time + 0.055);
    oGain.gain.setValueAtTime(volume * 0.72, time);
    oGain.gain.exponentialRampToValueAtTime(0.001, time + 0.075);
    osc.connect(oGain);
    oGain.connect(this.cabinetFilter);
    osc.start(time);
    osc.stop(time + 0.085);
  }

  private playLiveTom(time: number, freq: number, volume: number): void {
    if (!this.ctx || !this.cabinetFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.62, time + 0.11);

    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

    osc.connect(gain);
    gain.connect(this.cabinetFilter);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  private playCymbal(time: number, volume: number, dur: number): void {
    if (!this.ctx || !this.cabinetFilter || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 3400;
    filter.Q.value = 0.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.cabinetFilter);
    src.start(time);
    src.stop(time + dur + 0.015);
  }

  private playGallopBass(time: number, freq: number, dur: number, volume: number): void {
    if (!this.ctx || !this.cabinetFilter) return;
    // Picked Steve Harris-style electric bass: warm triangle fundamental + punchy low-mid growl
    const sub = this.ctx.createOscillator();
    const growl = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    sub.type = 'triangle';
    growl.type = 'sawtooth';
    sub.frequency.setValueAtTime(freq, time);
    growl.frequency.setValueAtTime(freq, time);

    const growlGain = this.ctx.createGain();
    growlGain.gain.value = 0.42;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, time);
    filter.frequency.exponentialRampToValueAtTime(340, time + dur);
    filter.Q.value = 1.6;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    sub.connect(filter);
    growl.connect(growlGain);
    growlGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.cabinetFilter);

    sub.start(time);
    growl.start(time);
    sub.stop(time + dur + 0.015);
    growl.stop(time + dur + 0.015);
  }

  private playWarmPowerChord(
    time: number,
    rootMidi: number,
    dur: number,
    volume: number,
    palmMuted: boolean
  ): void {
    if (!this.ctx || !this.cabinetFilter) return;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.crunchCurve;

    const cab = this.ctx.createBiquadFilter();
    cab.type = 'bandpass';
    cab.frequency.setValueAtTime(palmMuted ? 680 : 1250, time);
    cab.frequency.exponentialRampToValueAtTime(palmMuted ? 420 : 880, time + dur);
    cab.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    // Classic rock power chord: Root + Fifth + Octave
    for (const semi of [0, 7, 12]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(rootMidi + semi), time);
      osc.detune.setValueAtTime(semi === 12 ? 4 : -3, time);
      osc.connect(shaper);
      osc.start(time);
      osc.stop(time + dur + 0.018);
    }

    shaper.connect(cab);
    cab.connect(gain);
    gain.connect(this.cabinetFilter);
  }

  private playTwinGuitarLead(
    time: number,
    freq1: number,
    freq2: number,
    dur: number,
    volume: number
  ): void {
    if (!this.ctx || !this.cabinetFilter) return;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const shaper = this.ctx.createWaveShaper();
    const cab = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    // Warm singing tube-amp twin harmony guitars (micro hammer-on glide into pitch!)
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq1 * 0.985, time);
    osc1.frequency.exponentialRampToValueAtTime(freq1, time + 0.025);

    osc2.frequency.setValueAtTime(freq2 * 0.985, time);
    osc2.frequency.exponentialRampToValueAtTime(freq2, time + 0.025);

    const hGain = this.ctx.createGain();
    hGain.gain.value = 0.7;

    shaper.curve = this.tubeCurve;

    cab.type = 'bandpass';
    cab.frequency.setValueAtTime(1450, time);
    cab.frequency.exponentialRampToValueAtTime(1050, time + dur);
    cab.Q.value = 0.7;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.014);
    gain.gain.setValueAtTime(volume * 0.85, time + Math.max(0.02, dur * 0.7));
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc1.connect(shaper);
    osc2.connect(hGain);
    hGain.connect(shaper);
    shaper.connect(cab);
    cab.connect(gain);
    gain.connect(this.cabinetFilter);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }
}
