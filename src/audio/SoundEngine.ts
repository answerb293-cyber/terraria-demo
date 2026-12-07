type OscillatorKind = OscillatorType;

/**
 * Tiny procedural 8-bit sound engine built on the Web Audio API.
 * The AudioContext is created lazily on the first sound so browsers that
 * require a user gesture do not log policy warnings on page load.
 */
export class SoundEngine {
  muted = false;

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  playDig(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 130, 90, 0.055, 'square', 0.06);
      this.noise(ctx, 0.045, 0.05, 1800);
    });
  }

  playBreak(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.noise(ctx, 0.16, 0.16, 900);
      this.tone(ctx, 190, 60, 0.14, 'square', 0.09);
      this.tone(ctx, 95, 45, 0.2, 'triangle', 0.07, 0.025);
    });
  }

  playPlace(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 170, 120, 0.07, 'square', 0.075);
      this.noise(ctx, 0.035, 0.045, 700);
    });
  }

  playJump(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 240, 470, 0.12, 'square', 0.06);
    });
  }

  playPickup(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 660, 660, 0.055, 'square', 0.055);
      this.tone(ctx, 990, 990, 0.09, 'square', 0.05, 0.055);
    });
  }

  playSwing(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.noise(ctx, 0.11, 0.08, 2600);
      this.tone(ctx, 320, 170, 0.09, 'sawtooth', 0.035);
    });
  }

  playHit(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.noise(ctx, 0.08, 0.13, 600);
      this.tone(ctx, 150, 55, 0.11, 'square', 0.09);
    });
  }

  playHurt(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 420, 120, 0.24, 'sawtooth', 0.08);
      this.noise(ctx, 0.12, 0.07, 1100);
    });
  }

  playBow(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 180, 720, 0.09, 'triangle', 0.07);
      this.noise(ctx, 0.12, 0.05, 3200);
    });
  }

  playBossRoar(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 92, 38, 0.7, 'sawtooth', 0.13);
      this.tone(ctx, 62, 30, 0.85, 'square', 0.08, 0.05);
      this.noise(ctx, 0.7, 0.09, 260);
    });
  }

  playVictory(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((frequency, index) => {
        this.tone(ctx, frequency, frequency, 0.16, 'square', 0.065, index * 0.12);
        this.tone(ctx, frequency / 2, frequency / 2, 0.18, 'triangle', 0.035, index * 0.12);
      });
    });
  }

  private safe(action: () => void): void {
    if (this.muted) return;
    try {
      action();
    } catch {
      // Audio is strictly cosmetic; never let browser policy break the game.
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    }
    if (typeof window === 'undefined' || typeof window.AudioContext !== 'function') {
      return null;
    }
    const ctx = new window.AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    this.noiseBuffer = this.createNoiseBuffer(ctx);
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private tone(
    ctx: AudioContext,
    from: number,
    to: number,
    duration: number,
    type: OscillatorKind,
    volume: number,
    delay = 0,
  ): void {
    const master = this.master;
    if (!master) return;
    const start = ctx.currentTime + delay;
    const end = start + Math.max(0.02, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, from), start);
    if (Math.abs(to - from) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), end);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(end + 0.03);
  }

  private noise(
    ctx: AudioContext,
    duration: number,
    volume: number,
    filterFrequency: number,
    delay = 0,
  ): void {
    const master = this.master;
    const buffer = this.noiseBuffer;
    if (!master || !buffer) return;
    const start = ctx.currentTime + delay;
    const end = start + Math.max(0.02, duration);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFrequency, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, filterFrequency * 0.4), end);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0002, volume), start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
    source.stop(end + 0.03);
  }
}
