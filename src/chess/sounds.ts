import type { SoundPackId } from './types.ts';

export type SoundEvent =
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'promote'
  | 'gameStart'
  | 'gameEnd'
  | 'victoryFanfare'
  | 'illegal'
  | 'tick'
  | 'notify';

class ChessSoundEngine {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public play(event: SoundEvent, pack: SoundPackId = 'wood', volume = 0.7): void {
    if (volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gainMaster = ctx.createGain();
    gainMaster.gain.value = Math.max(0, Math.min(1, volume)) * 0.45;
    gainMaster.connect(ctx.destination);

    if (event === 'victoryFanfare') {
      const notes = [
        { f: 523.25, d: 0.14, del: 0 },     // C5
        { f: 659.25, d: 0.14, del: 0.09 },  // E5
        { f: 783.99, d: 0.16, del: 0.18 },  // G5
        { f: 1046.5, d: 0.55, del: 0.28 },  // C6
      ];
      notes.forEach((n) => {
        this.playTone(ctx, gainMaster, pack === 'retro' ? 'square' : 'triangle', n.f, n.f, now + n.del, n.d, 0.52);
        this.playTone(ctx, gainMaster, 'sine', n.f * 1.5, n.f * 1.5, now + n.del + 0.02, n.d * 0.9, 0.16);
      });
      this.playTone(ctx, gainMaster, 'sine', 659.25, 659.25, now + 0.28, 0.58, 0.28);
      this.playTone(ctx, gainMaster, 'sine', 783.99, 783.99, now + 0.28, 0.58, 0.24);
      return;
    }

    switch (pack) {
      case 'wood':
        this.playWood(ctx, gainMaster, event, now);
        break;
      case 'tournament':
        this.playTournament(ctx, gainMaster, event, now);
        break;
      case 'crystal':
        this.playCrystal(ctx, gainMaster, event, now);
        break;
      case 'retro':
        this.playRetro(ctx, gainMaster, event, now);
        break;
    }
  }

  private playTone(
    ctx: AudioContext,
    dest: AudioNode,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    startTime: number,
    duration: number,
    peak = 0.8,
  ) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peak, startTime + Math.min(0.01, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playNoise(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    duration: number,
    filterFreq: number,
    peak = 0.5,
  ) {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.25));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(startTime);
  }

  private playWood(ctx: AudioContext, dest: AudioNode, ev: SoundEvent, t: number) {
    if (ev === 'move') {
      this.playTone(ctx, dest, 'triangle', 260, 110, t, 0.075, 0.9);
      this.playNoise(ctx, dest, t, 0.045, 720, 0.45);
    } else if (ev === 'capture') {
      this.playTone(ctx, dest, 'triangle', 320, 88, t, 0.1, 1);
      this.playNoise(ctx, dest, t, 0.075, 980, 0.8);
      this.playTone(ctx, dest, 'sine', 190, 95, t + 0.03, 0.07, 0.55);
    } else if (ev === 'castle') {
      this.playTone(ctx, dest, 'triangle', 240, 105, t, 0.065, 0.8);
      this.playNoise(ctx, dest, t, 0.04, 650, 0.4);
      this.playTone(ctx, dest, 'triangle', 290, 120, t + 0.095, 0.075, 0.85);
      this.playNoise(ctx, dest, t + 0.095, 0.045, 780, 0.45);
    } else if (ev === 'check') {
      this.playTone(ctx, dest, 'triangle', 480, 320, t, 0.12, 0.9);
      this.playTone(ctx, dest, 'sine', 640, 440, t + 0.06, 0.15, 0.55);
    } else if (ev === 'promote') {
      this.playTone(ctx, dest, 'triangle', 392, 392, t, 0.09, 0.7);
      this.playTone(ctx, dest, 'triangle', 523.25, 523.25, t + 0.08, 0.1, 0.75);
      this.playTone(ctx, dest, 'sine', 659.25, 659.25, t + 0.16, 0.22, 0.75);
    } else if (ev === 'gameStart') {
      this.playTone(ctx, dest, 'triangle', 330, 330, t, 0.11, 0.65);
      this.playTone(ctx, dest, 'triangle', 440, 440, t + 0.09, 0.18, 0.75);
    } else if (ev === 'gameEnd') {
      this.playTone(ctx, dest, 'triangle', 523.25, 523.25, t, 0.14, 0.65);
      this.playTone(ctx, dest, 'triangle', 440, 440, t + 0.13, 0.14, 0.65);
      this.playTone(ctx, dest, 'sine', 392, 349.23, t + 0.26, 0.34, 0.7);
    } else if (ev === 'illegal') {
      this.playTone(ctx, dest, 'sawtooth', 170, 120, t, 0.09, 0.32);
    } else if (ev === 'tick') {
      this.playNoise(ctx, dest, t, 0.025, 1600, 0.35);
    } else if (ev === 'notify') {
      this.playTone(ctx, dest, 'sine', 660, 880, t, 0.14, 0.45);
    }
  }

  private playTournament(ctx: AudioContext, dest: AudioNode, ev: SoundEvent, t: number) {
    if (ev === 'move') {
      this.playNoise(ctx, dest, t, 0.035, 1250, 0.65);
      this.playTone(ctx, dest, 'sine', 310, 160, t, 0.045, 0.5);
    } else if (ev === 'capture') {
      this.playNoise(ctx, dest, t, 0.06, 1550, 0.9);
      this.playTone(ctx, dest, 'triangle', 380, 130, t, 0.075, 0.75);
    } else if (ev === 'castle') {
      this.playNoise(ctx, dest, t, 0.03, 1200, 0.55);
      this.playNoise(ctx, dest, t + 0.085, 0.035, 1400, 0.65);
    } else if (ev === 'check') {
      this.playTone(ctx, dest, 'sine', 820, 620, t, 0.12, 0.7);
      this.playNoise(ctx, dest, t, 0.04, 1800, 0.5);
    } else {
      this.playWood(ctx, dest, ev, t);
    }
  }

  private playCrystal(ctx: AudioContext, dest: AudioNode, ev: SoundEvent, t: number) {
    if (ev === 'move') {
      this.playTone(ctx, dest, 'sine', 587.33, 659.25, t, 0.14, 0.5);
      this.playTone(ctx, dest, 'sine', 1174.66, 1174.66, t, 0.08, 0.2);
    } else if (ev === 'capture') {
      this.playTone(ctx, dest, 'sine', 783.99, 523.25, t, 0.22, 0.65);
      this.playTone(ctx, dest, 'triangle', 1046.5, 1046.5, t, 0.12, 0.25);
    } else if (ev === 'castle') {
      this.playTone(ctx, dest, 'sine', 523.25, 523.25, t, 0.12, 0.45);
      this.playTone(ctx, dest, 'sine', 783.99, 783.99, t + 0.09, 0.18, 0.5);
    } else if (ev === 'check') {
      this.playTone(ctx, dest, 'sine', 987.77, 880, t, 0.22, 0.6);
      this.playTone(ctx, dest, 'sine', 1318.5, 1318.5, t + 0.05, 0.24, 0.4);
    } else if (ev === 'promote') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        this.playTone(ctx, dest, 'sine', f, f, t + idx * 0.07, 0.22, 0.45);
      });
    } else if (ev === 'gameEnd') {
      [659.25, 587.33, 523.25].forEach((f, idx) => {
        this.playTone(ctx, dest, 'sine', f, f, t + idx * 0.12, 0.3, 0.45);
      });
    } else {
      this.playWood(ctx, dest, ev, t);
    }
  }

  private playRetro(ctx: AudioContext, dest: AudioNode, ev: SoundEvent, t: number) {
    if (ev === 'move') {
      this.playTone(ctx, dest, 'square', 320, 440, t, 0.055, 0.24);
    } else if (ev === 'capture') {
      this.playTone(ctx, dest, 'square', 460, 140, t, 0.1, 0.28);
    } else if (ev === 'castle') {
      this.playTone(ctx, dest, 'square', 280, 280, t, 0.05, 0.22);
      this.playTone(ctx, dest, 'square', 420, 420, t + 0.06, 0.06, 0.22);
    } else if (ev === 'check') {
      this.playTone(ctx, dest, 'square', 660, 880, t, 0.07, 0.26);
      this.playTone(ctx, dest, 'square', 880, 660, t + 0.08, 0.09, 0.26);
    } else if (ev === 'promote') {
      [392, 523, 659, 784].forEach((f, i) => {
        this.playTone(ctx, dest, 'square', f, f, t + i * 0.06, 0.08, 0.24);
      });
    } else if (ev === 'gameStart') {
      this.playTone(ctx, dest, 'square', 262, 523, t, 0.14, 0.25);
    } else if (ev === 'gameEnd') {
      [523, 392, 330, 262].forEach((f, i) => {
        this.playTone(ctx, dest, 'square', f, f, t + i * 0.09, 0.12, 0.24);
      });
    } else {
      this.playTone(ctx, dest, 'square', 220, 180, t, 0.07, 0.2);
    }
  }

  /**
   * Synthesizes hilarious meme sound effects with zero external audio assets
   */
  public playMeme(
    meme: 'airhorn' | 'bonk' | 'boom' | 'laser' | 'teleport' | 'magic' | 'victory',
    volume = 0.8,
  ): void {
    if (volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const gainMaster = ctx.createGain();
    gainMaster.gain.value = Math.max(0, Math.min(1, volume)) * 0.55;
    gainMaster.connect(ctx.destination);

    if (meme === 'airhorn') {
      // Iconic MLG airhorn stutter blast
      const blasts = [0, 0.11, 0.22, 0.38];
      blasts.forEach((offset, idx) => {
        const dur = idx === blasts.length - 1 ? 0.42 : 0.09;
        [466, 700, 932].forEach((freq) => {
          this.playTone(ctx, gainMaster, 'sawtooth', freq, freq * 1.01, t + offset, dur, 0.32);
        });
      });
    } else if (meme === 'bonk') {
      // Comic wooden hollow bonk
      this.playTone(ctx, gainMaster, 'sine', 680, 95, t, 0.16, 0.65);
      this.playNoise(ctx, gainMaster, t, 0.04, 900, 0.4);
    } else if (meme === 'boom') {
      // 808 tactical detonation sub-bass drop & explosion rumble
      this.playTone(ctx, gainMaster, 'sine', 110, 24, t, 0.75, 0.95);
      this.playNoise(ctx, gainMaster, t, 0.45, 220, 0.85);
      this.playNoise(ctx, gainMaster, t + 0.04, 0.35, 120, 0.6);
    } else if (meme === 'laser') {
      // Sci-fi orbital laser zap
      this.playTone(ctx, gainMaster, 'sawtooth', 3600, 65, t, 0.18, 0.75);
      this.playNoise(ctx, gainMaster, t, 0.08, 2400, 0.4);
    } else if (meme === 'teleport') {
      // Cosmic quantum warp shimmer
      this.playTone(ctx, gainMaster, 'triangle', 220, 1850, t, 0.28, 0.5);
      this.playTone(ctx, gainMaster, 'sine', 440, 2400, t + 0.03, 0.25, 0.4);
    } else if (meme === 'magic') {
      // Celestial transmuting chime
      [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, idx) => {
        this.playTone(ctx, gainMaster, 'sine', f, f, t + idx * 0.045, 0.25, 0.4);
      });
    } else if (meme === 'victory') {
      // Triumphant comedic fanfare
      const notes = [
        { f: 523.25, d: 0.12, del: 0 },
        { f: 659.25, d: 0.12, del: 0.13 },
        { f: 783.99, d: 0.12, del: 0.26 },
        { f: 1046.5, d: 0.45, del: 0.39 },
      ];
      notes.forEach((n) => {
        this.playTone(ctx, gainMaster, 'triangle', n.f, n.f, t + n.del, n.d, 0.5);
        this.playTone(ctx, gainMaster, 'sine', n.f * 2, n.f * 2, t + n.del, n.d, 0.25);
      });
    }
  }
}

export const soundEngine = new ChessSoundEngine();

