import type { GalleryPhase } from '../three/GalleryScene';

interface ChordStep {
  bass: number;
  chord: number[];
  melody: number[];
}

// Meditative classical progression (D major / B minor, Gymnopédie-inspired warm voicings)
const PROGRESSION: ChordStep[] = [
  {
    bass: 98.0, // G2
    chord: [196.0, 246.94, 293.66, 369.99], // G3, B3, D4, F#4 (Gmaj7)
    melody: [587.33, 659.25, 587.33, 493.88], // D5, E5, D5, B4
  },
  {
    bass: 73.42, // D2
    chord: [220.0, 277.18, 329.63, 369.99], // A3, C#4, E4, F#4 (Dmaj9)
    melody: [440.0, 493.88, 554.37, 440.0], // A4, B4, C#5, A4
  },
  {
    bass: 123.47, // B2
    chord: [220.0, 293.66, 369.99, 440.0], // A3, D4, F#4, A4 (Bm7)
    melody: [587.33, 554.37, 493.88, 369.99], // D5, C#5, B4, F#4
  },
  {
    bass: 92.5, // F#2
    chord: [185.0, 220.0, 277.18, 329.63], // F#3, A3, C#4, E4 (F#m7)
    melody: [440.0, 493.88, 369.99, 329.63], // A4, B4, F#4, E4
  },
  {
    bass: 82.41, // E2
    chord: [196.0, 246.94, 293.66, 369.99], // G3, B3, D4, F#4 (Em9)
    melody: [493.88, 587.33, 659.25, 493.88], // B4, D5, E5, B4
  },
  {
    bass: 110.0, // A2
    chord: [196.0, 246.94, 293.66, 329.63], // G3, B3, D4, E4 (A13sus4)
    melody: [440.0, 369.99, 329.63, 293.66], // A4, F#4, E4, D4
  },
];

function createMuseumImpulseResponse(ctx: AudioContext): AudioBuffer {
  const duration = 3.6;
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  // Deterministic pseudo-random generator for clean, repeatable gallery acoustics
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return ((seed - 1) / 2147483646) * 2 - 1;
  };

  const earlyTapMs = [19, 34, 53, 79, 112];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 1.45) * Math.min(1, t / 0.025);
      // Warm low-passed diffuse hall reflection tail
      const white = rand();
      lp = lp * 0.78 + white * 0.22;
      data[i] = lp * env * 0.42;
    }

    // Subtle limestone wall early reflections
    earlyTapMs.forEach((ms, idx) => {
      const tapSample = Math.floor(((ms + ch * 5) / 1000) * sampleRate);
      if (tapSample < length) {
        data[tapSample] += (0.28 / (idx + 1)) * (idx % 2 === 0 ? 1 : -1);
      }
    });
  }

  return buffer;
}

function createRoomNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const seconds = 4;
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return ((seed - 1) / 2147483646) * 2 - 1;
  };

  for (let i = 0; i < length; i++) {
    const w = rand();
    // Smooth pink/brown room hush
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.05;
  }

  return buffer;
}

export class GallerySoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private transitionGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: ConvolverNode | null = null;

  private padOscs: Array<{ osc: OscillatorNode; gain: GainNode }> = [];
  private shimmerOscs: OscillatorNode[] = [];
  private roomSource: AudioBufferSourceNode | null = null;

  private schedulerTimer: number | null = null;
  private echoTimer: number | null = null;

  private stepIndex = 0;
  private beatInBar = 0;
  private isEnabled = true;
  private isStarted = false;
  private disposed = false;

  private currentPhase: GalleryPhase = 'IDLE_BROWSER';
  private infoVisible = false;
  private narrationDucking = false;

  /**
   * Unlocks/initializes the Web Audio graph inside a user interaction gesture.
   */
  public async ensureStarted(): Promise<boolean> {
    if (this.disposed) return false;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.masterGain = master;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.connect(master);

      const dry = ctx.createGain();
      dry.gain.value = 0.42;
      dry.connect(compressor);
      this.dryBus = dry;

      const convolver = ctx.createConvolver();
      convolver.buffer = createMuseumImpulseResponse(ctx);
      const wet = ctx.createGain();
      wet.gain.value = 0.72;
      convolver.connect(wet);
      wet.connect(compressor);
      this.reverbBus = convolver;

      // Sub-mix buses for phase-driven crossfades
      const ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.75;
      ambientGain.connect(convolver);
      this.ambientGain = ambientGain;

      const musicGain = ctx.createGain();
      musicGain.gain.value = 0.4;
      musicGain.connect(dry);
      musicGain.connect(convolver);
      this.musicGain = musicGain;

      const transitionGain = ctx.createGain();
      transitionGain.gain.value = 0;
      transitionGain.connect(convolver);
      this.transitionGain = transitionGain;

      this.setupRoomTone(ctx, ambientGain);
      this.setupChamberPad(ctx, musicGain);
      this.setupParticleShimmer(ctx, transitionGain);
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }

    if (!this.isStarted) {
      this.isStarted = true;
      this.startSchedulers();
    }

    this.applyPhaseMix();
    return true;
  }

  private setupRoomTone(ctx: AudioContext, target: AudioNode) {
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = createRoomNoiseBuffer(ctx);
    noiseSrc.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 165;
    filter.Q.value = 0.65;

    const roomLevel = ctx.createGain();
    roomLevel.gain.value = 0.24;

    noiseSrc.connect(filter);
    filter.connect(roomLevel);
    roomLevel.connect(target);
    noiseSrc.start();
    this.roomSource = noiseSrc;
  }

  private setupChamberPad(ctx: AudioContext, target: AudioNode) {
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 460;
    padFilter.Q.value = 0.5;
    padFilter.connect(target);

    const initialChord = PROGRESSION[0];
    const freqs = [initialChord.bass * 2, initialChord.chord[0], initialChord.chord[2]];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;

      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.042 : 0.024;

      osc.connect(g);
      g.connect(padFilter);
      osc.start();
      this.padOscs.push({ osc, gain: g });
    });
  }

  private setupParticleShimmer(ctx: AudioContext, target: AudioNode) {
    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'bandpass';
    shimmerFilter.frequency.value = 880;
    shimmerFilter.Q.value = 1.4;
    shimmerFilter.connect(target);

    const shimmerFreqs = [440, 659.25, 880]; // A4, E5, A5 open fifth/octave
    shimmerFreqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;

      const g = ctx.createGain();
      g.gain.value = 0.024 / (i + 1);

      osc.connect(g);
      g.connect(shimmerFilter);
      osc.start();
      this.shimmerOscs.push(osc);
    });
  }

  private playFeltPianoNote(freq: number, velocity: number, durationSec: number) {
    if (!this.ctx || !this.musicGain || !this.isEnabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(velocity, now + 0.032);
    noteGain.gain.exponentialRampToValueAtTime(velocity * 0.35, now + durationSec * 0.42);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(1450, now);
    toneFilter.frequency.exponentialRampToValueAtTime(420, now + durationSec * 0.8);

    const fundamental = ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, now);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, now);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.14;

    fundamental.connect(toneFilter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(toneFilter);
    toneFilter.connect(noteGain);
    noteGain.connect(this.musicGain);

    fundamental.start(now);
    overtone.start(now);
    fundamental.stop(now + durationSec + 0.05);
    overtone.stop(now + durationSec + 0.05);
  }

  private playDistantHallEcho() {
    if (!this.ctx || !this.ambientGain || !this.isEnabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Gentle distant gallery resonance chime/breath
    const step = PROGRESSION[this.stepIndex % PROGRESSION.length];
    const freq = step.chord[Math.floor(Math.random() * step.chord.length)] * 2;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.022, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);

    osc.connect(g);
    g.connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 4.3);
  }

  private startSchedulers() {
    // 1.15s calm meditative classical beat (~52 BPM)
    this.schedulerTimer = window.setInterval(() => {
      if (this.disposed || !this.ctx || this.ctx.state !== 'running' || !this.isEnabled) return;

      const step = PROGRESSION[this.stepIndex % PROGRESSION.length];
      const now = this.ctx.currentTime;

      if (this.beatInBar === 0) {
        // Warm low bass + glide chamber pad to new chord
        this.playFeltPianoNote(step.bass * 2, 0.075, 4.6);
        const padTargets = [step.bass * 2, step.chord[0], step.chord[2]];
        this.padOscs.forEach((p, idx) => {
          p.osc.frequency.setTargetAtTime(padTargets[idx], now, 0.65);
        });
      }

      if (this.beatInBar === 1) {
        this.playFeltPianoNote(step.chord[0], 0.048, 3.2);
        this.playFeltPianoNote(step.chord[1], 0.044, 3.2);
      }

      if (this.beatInBar === 2) {
        this.playFeltPianoNote(step.chord[2], 0.046, 3.1);
        this.playFeltPianoNote(step.chord[3], 0.042, 3.1);
      }

      // Gentle upper melody note on beats 1 and 3
      const melIdx = this.beatInBar % step.melody.length;
      if (this.beatInBar === 1 || this.beatInBar === 3) {
        this.playFeltPianoNote(step.melody[melIdx], 0.056, 3.6);
      }

      this.beatInBar++;
      if (this.beatInBar >= 4) {
        this.beatInBar = 0;
        this.stepIndex = (this.stepIndex + 1) % PROGRESSION.length;
      }
    }, 1150);

    // Subtle museum hall echo swells every ~5.5 seconds
    this.echoTimer = window.setInterval(() => {
      if (this.disposed || !this.ctx || this.ctx.state !== 'running' || !this.isEnabled) return;
      this.playDistantHallEcho();
    }, 5600);
  }

  public setPhase(phase: GalleryPhase, infoVisible: boolean) {
    this.currentPhase = phase;
    this.infoVisible = infoVisible;
    this.applyPhaseMix();
  }

  public setNarrationDucking(ducked: boolean) {
    if (this.narrationDucking !== ducked) {
      this.narrationDucking = ducked;
      this.applyPhaseMix();
    }
  }

  public setEnabled(enabled: boolean) {
    this.isEnabled = enabled;
    if (enabled) {
      void this.ensureStarted();
    } else {
      this.applyPhaseMix();
    }
  }

  public getEnabled(): boolean {
    return this.isEnabled;
  }

  private applyPhaseMix() {
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.musicGain || !this.transitionGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const masterTarget = this.isEnabled ? 0.34 : 0.0;
    this.masterGain.gain.setTargetAtTime(masterTarget, now, this.isEnabled ? 0.85 : 0.3);

    let ambientTarget = 0.65;
    let musicTarget = 0.5;
    let transitionTarget = 0.0;

    switch (this.currentPhase) {
      case 'IDLE_BROWSER':
        ambientTarget = 0.82;
        musicTarget = 0.36;
        transitionTarget = 0.0;
        break;
      case 'DISSOLVING_TO_STAGE':
        ambientTarget = 0.65;
        musicTarget = 0.56;
        transitionTarget = 0.72;
        break;
      case 'FLYING_TO_STAGE':
        ambientTarget = 0.52;
        musicTarget = 0.86;
        transitionTarget = 0.9;
        break;
      case 'EXHIBITING':
        ambientTarget = 0.48;
        musicTarget = this.infoVisible ? 0.76 : 1.0;
        transitionTarget = 0.0;
        break;
    }

    const duckMultiplier = this.narrationDucking ? 0.28 : 1.0;
    this.ambientGain.gain.setTargetAtTime(ambientTarget * (this.narrationDucking ? 0.55 : 1.0), now, 0.7);
    this.musicGain.gain.setTargetAtTime(musicTarget * duckMultiplier, now, 0.55);
    this.transitionGain.gain.setTargetAtTime(transitionTarget, now, 0.55);
  }

  public dispose() {
    this.disposed = true;
    if (this.schedulerTimer !== null) clearInterval(this.schedulerTimer);
    if (this.echoTimer !== null) clearInterval(this.echoTimer);
    try {
      this.roomSource?.stop();
      this.padOscs.forEach((p) => p.osc.stop());
      this.shimmerOscs.forEach((o) => o.stop());
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors on already-closed contexts
    }
    this.ctx = null;
  }
}
