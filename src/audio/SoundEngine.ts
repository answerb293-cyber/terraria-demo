import { TILE_SIZE, UNDERWORLD_START_Y } from '../constants';
import { getBiomeAtTile } from '../render/parallax';
import type { GameState } from '../types';
import { isAnyExtraBossActive } from '../systems/ExtraBossesSystem';

type OscillatorKind = OscillatorType;

export type BgmTrackId =
  | 'forest_day'
  | 'forest_night'
  | 'underground'
  | 'corruption'
  | 'dungeon'
  | 'underworld'
  | 'ocean'
  | 'boss_epic';

export const BGM_TRACK_LABELS: Record<BgmTrackId, string> = {
  forest_day: '森林·白昼',
  forest_night: '森林·星夜',
  underground: '幽暗洞穴',
  corruption: '腐化之地',
  dungeon: '古老地牢',
  underworld: '烈焰地狱',
  ocean: '碧海潮声',
  boss_epic: 'Boss 决战',
};

type BgmStep = number | null;

interface BgmPattern {
  bpm: number;
  wave: OscillatorKind;
  lead: BgmStep[];
  bass: BgmStep[];
}

const BGM_GAIN = 0.16;
const BGM_STEPS = 16;

function note(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Turns a 16-step MIDI sketch into absolute frequencies, keeping rests as null. */
function melody(...steps: BgmStep[]): BgmStep[] {
  return steps.map((step) => (step === null ? null : note(step)));
}

/**
 * Eight hand-written 16-step loops. Each theme keeps a short, hummable motif
 * so biomes read instantly even without any external audio assets.
 */
const BGM_PATTERNS: Record<BgmTrackId, BgmPattern> = {
  forest_day: {
    bpm: 112,
    wave: 'square',
    lead: melody(72, 76, 79, 76, 81, 79, 76, 74, 72, 74, 76, 79, 84, 81, 79, 76),
    bass: melody(48, null, 55, null, 45, null, 52, null, 41, null, 48, null, 43, null, 55, null),
  },
  forest_night: {
    bpm: 78,
    wave: 'triangle',
    lead: melody(69, 72, 76, 72, 74, 72, 69, 67, 69, 72, 76, 79, 76, 72, 69, null),
    bass: melody(45, null, 52, null, 41, null, 48, null, 43, null, 50, null, 45, null, 52, null),
  },
  underground: {
    bpm: 104,
    wave: 'sine',
    lead: melody(84, null, 88, null, 91, 88, 84, null, 79, null, 84, null, 88, 91, 88, null),
    bass: melody(36, null, null, 36, 41, null, null, 41, 43, null, null, 43, 38, null, null, 38),
  },
  corruption: {
    bpm: 90,
    wave: 'sawtooth',
    lead: melody(60, 61, 60, 58, 60, 63, 61, 60, 56, 58, 60, 61, 63, 61, 60, 58),
    bass: melody(36, 37, 36, 35, 36, 37, 36, 34, 32, 33, 32, 31, 36, 35, 34, 33),
  },
  dungeon: {
    bpm: 96,
    wave: 'sawtooth',
    lead: melody(62, 65, 69, 74, 72, 69, 65, 62, 60, 62, 65, 69, 72, 69, 65, 62),
    bass: melody(38, null, 45, null, 36, null, 43, null, 34, null, 41, null, 38, null, 45, null),
  },
  underworld: {
    bpm: 116,
    wave: 'sawtooth',
    lead: melody(64, 65, 67, 68, 67, 65, 64, 63, 64, 67, 71, 72, 71, 67, 65, 64),
    bass: melody(40, 40, 41, 41, 43, 43, 45, 45, 47, 47, 48, 48, 43, 43, 40, 40),
  },
  ocean: {
    bpm: 88,
    wave: 'triangle',
    lead: melody(67, 69, 71, 74, 76, 74, 71, 69, 67, 71, 74, 79, 76, 74, 71, 69),
    bass: melody(43, null, 50, null, 47, null, 50, null, 43, null, 47, null, 38, null, 43, null),
  },
  boss_epic: {
    bpm: 156,
    wave: 'square',
    lead: melody(76, 79, 83, 79, 88, 86, 83, 79, 76, 79, 83, 86, 88, 91, 88, 83),
    bass: melody(40, 40, 40, 40, 36, 36, 36, 36, 38, 38, 38, 38, 35, 35, 35, 35),
  },
};

/**
 * Picks the background theme for the current game state. Priority is
 * deliberately fixed so a boss fight always overrides the local biome.
 */
export function selectBgmTrack(state: GameState): BgmTrackId {
  const player = state.player;
  const playerTx = Math.floor(player.x / TILE_SIZE);
  const playerTy = Math.floor(player.y / TILE_SIZE);
  const world = state.world;

  // Major invasions (goblin army / martian madness / hardmode world events)
  // escalate to the epic battle theme, matching the urgency of a boss encounter.
  if (
    state.invasion?.active &&
    (state.invasion.kind === 'goblin_army' ||
      state.invasion.kind === 'martian_madness' ||
      state.invasion.kind === 'solar_eclipse' ||
      state.invasion.kind === 'pirate_invasion' ||
      state.invasion.kind === 'pumpkin_moon' ||
      state.invasion.kind === 'frost_moon')
  ) {
    return 'boss_epic';
  }

  if (
    state.boss.active ||
    state.wormBoss?.active ||
    state.wallBoss?.active ||
    state.kingSlime?.active ||
    state.skeletron?.active ||
    state.twinsBoss?.active ||
    state.destroyerBoss?.active ||
    state.skeletronPrime?.active ||
    state.moonLord?.active ||
    state.queenBee?.active ||
    state.plantera?.active ||
    isAnyExtraBossActive(state)
  ) {
    return 'boss_epic';
  }

  if (playerTy >= (world.underworldStartY ?? UNDERWORLD_START_Y) - 4) {
    return 'underworld';
  }

  if (
    world.dungeonEntranceX !== undefined &&
    Math.abs(playerTx - world.dungeonEntranceX) <= 22 &&
    playerTy >= (world.dungeonEntranceY ?? 52) - 12
  ) {
    return 'dungeon';
  }

  // v2.12.0 ocean biomes: coastal theme outranks the generic underground and
  // corruption fallbacks, so both world edges play their own seaside motif.
  if (getBiomeAtTile(world, playerTx, playerTy) === 'ocean') {
    return 'ocean';
  }

  // Hardmode Underground Corruption keeps the eerie surface Corruption theme.
  if (
    world.hardmodeCorruptionUnlocked === true &&
    getBiomeAtTile(world, playerTx, playerTy) === 'underground_corruption'
  ) {
    return 'corruption';
  }

  const surfaceY =
    world.surfaceHeights[playerTx] ?? Math.floor(world.height * 0.4);
  if (playerTy >= surfaceY + 12) {
    return 'underground';
  }

  if (
    world.corruptionStartX !== undefined &&
    playerTx >= world.corruptionStartX
  ) {
    return 'corruption';
  }

  if (state.time.dayTime >= 0.6) {
    return 'forest_night';
  }

  return 'forest_day';
}

/**
 * Tiny procedural 8-bit sound engine built on the Web Audio API.
 * The AudioContext is created lazily on the first sound so browsers that
 * require a user gesture do not log policy warnings on page load.
 */
export class SoundEngine {
  muted = false;
  bgmMuted = false;
  currentTrack: BgmTrackId | null = null;

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgmStep = 0;
  private bgmTimer = 0;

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

  /** Soft water splash, reused by fishing and liquid interactions later on. */
  playSplash(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.noise(ctx, 0.2, 0.1, 2200);
      this.tone(ctx, 620, 180, 0.16, 'sine', 0.05);
    });
  }

  /** Crisp ascending blip for inventory sorting / quick stacking. */
  playSort(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 740, 740, 0.045, 'square', 0.045);
      this.tone(ctx, 988, 988, 0.05, 'square', 0.04, 0.045);
      this.tone(ctx, 1319, 1319, 0.06, 'square', 0.035, 0.09);
    });
  }

  /**
   * Must be called from a real user gesture so the AudioContext can resume.
   * Safe to call in Node / headless tests where Web Audio does not exist.
   */
  unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (ctx?.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
    } catch {
      // Audio is cosmetic; a blocked context must never break the game.
    }
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    this.applyBgmVolume();
  }

  /**
   * Advances the selected BGM loop. The current track is always recorded even
   * before the AudioContext is unlocked, so music starts as soon as the player
   * interacts without ever creating a context during page load.
   */
  updateBgm(track: BgmTrackId, dt: number): void {
    if (this.currentTrack !== track) {
      this.currentTrack = track;
      this.bgmStep = 0;
      this.bgmTimer = 0;
    }

    if (this.muted || this.bgmMuted) {
      this.applyBgmVolume();
      return;
    }

    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.bgmGain) {
      return;
    }

    this.applyBgmVolume();
    const pattern = BGM_PATTERNS[track];
    const stepDuration = 60 / pattern.bpm / 2;
    this.bgmTimer += Math.min(Math.max(0, dt), 0.25);

    let guard = 0;
    while (this.bgmTimer >= stepDuration && guard < 4) {
      this.bgmTimer -= stepDuration;
      this.playBgmStep(ctx, pattern, this.bgmStep, stepDuration);
      this.bgmStep = (this.bgmStep + 1) % BGM_STEPS;
      guard += 1;
    }
  }

  private playBgmStep(
    ctx: AudioContext,
    pattern: BgmPattern,
    step: number,
    stepDuration: number,
  ): void {
    const lead = pattern.lead[step % BGM_STEPS] ?? null;
    const bass = pattern.bass[step % BGM_STEPS] ?? null;
    if (lead !== null) {
      this.bgmTone(ctx, lead, stepDuration * 0.82, pattern.wave, 0.5);
    }
    if (bass !== null) {
      this.bgmTone(ctx, bass, stepDuration * 1.7, 'triangle', 0.34, 0.006);
    }
  }

  private applyBgmVolume(): void {
    if (!this.bgmGain) return;
    const target = this.muted || this.bgmMuted ? 0 : BGM_GAIN;
    try {
      if (this.ctx) {
        this.bgmGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
      } else {
        this.bgmGain.gain.value = target;
      }
    } catch {
      this.bgmGain.gain.value = target;
    }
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
    const bgmGain = ctx.createGain();
    bgmGain.gain.value = this.muted || this.bgmMuted ? 0 : BGM_GAIN;
    bgmGain.connect(master);
    this.bgmGain = bgmGain;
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

  private bgmTone(
    ctx: AudioContext,
    frequency: number,
    duration: number,
    type: OscillatorKind,
    volume: number,
    delay = 0,
  ): void {
    const bgmGain = this.bgmGain;
    if (!bgmGain) return;
    const start = ctx.currentTime + delay;
    const end = start + Math.max(0.04, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, frequency), start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(bgmGain);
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
