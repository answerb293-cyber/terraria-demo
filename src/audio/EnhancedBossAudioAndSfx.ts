import { TileType } from '../types';

/**
 * v2.29.0 Enhanced Audio:
 * 1) 6 Distinct Boss BGM Themes (Boss 1, Boss 2, Plantera Rock, Empress Synth,
 *    Moon Lord Epic, Event Boss Gothic)
 * 2) 6 Terrain Material Dig & Footstep SFX (dirt, stone, wood, metal, snow, water)
 */

export type BossBgmThemeId =
  | 'boss_1'
  | 'boss_2'
  | 'plantera_rock'
  | 'empress_synth'
  | 'moon_lord_epic'
  | 'event_boss';

export interface BossBgmTheme {
  id: BossBgmThemeId;
  label: string;
  bpm: number;
  waveform: OscillatorType;
  leadNotesHz: readonly number[];
  bassNotesHz: readonly number[];
}

export const BOSS_BGM_THEMES: Record<BossBgmThemeId, BossBgmTheme> = {
  boss_1: {
    id: 'boss_1',
    label: 'Boss 1 · 紧迫电子交锋',
    bpm: 148,
    waveform: 'square',
    leadNotesHz: [330, 392, 440, 494, 440, 392, 330, 294],
    bassNotesHz: [110, 110, 130.8, 146.8],
  },
  boss_2: {
    id: 'boss_2',
    label: 'Boss 2 · 疾速机械金属',
    bpm: 162,
    waveform: 'sawtooth',
    leadNotesHz: [294, 349, 440, 523, 466, 392, 349, 294],
    bassNotesHz: [98, 98, 116.5, 130.8],
  },
  plantera_rock: {
    id: 'plantera_rock',
    label: '世纪之花 · 重金属丛林摇滚',
    bpm: 168,
    waveform: 'sawtooth',
    leadNotesHz: [329.6, 349.2, 440, 392, 329.6, 293.7, 329.6, 493.9],
    bassNotesHz: [82.4, 82.4, 98, 110],
  },
  empress_synth: {
    id: 'empress_synth',
    label: '光之女皇 · 炫彩高速电子风',
    bpm: 174,
    waveform: 'triangle',
    leadNotesHz: [523.3, 659.3, 784, 1046.5, 880, 784, 659.3, 587.3],
    bassNotesHz: [130.8, 164.8, 196, 174.6],
  },
  moon_lord_epic: {
    id: 'moon_lord_epic',
    label: '月亮领主 · 星界史诗终章',
    bpm: 138,
    waveform: 'sawtooth',
    leadNotesHz: [220, 261.6, 329.6, 415.3, 392, 329.6, 261.6, 246.9],
    bassNotesHz: [55, 65.4, 73.4, 82.4],
  },
  event_boss: {
    id: 'event_boss',
    label: '节日 Boss · 哥特狂欢战曲',
    bpm: 156,
    waveform: 'square',
    leadNotesHz: [293.7, 349.2, 415.3, 440, 392, 349.2, 311.1, 293.7],
    bassNotesHz: [73.4, 87.3, 98, 110],
  },
};

export function getBossBgmThemeForKind(bossKind: string): BossBgmTheme {
  if (bossKind === 'plantera') return BOSS_BGM_THEMES.plantera_rock;
  if (bossKind === 'empress_of_light') return BOSS_BGM_THEMES.empress_synth;
  if (bossKind === 'moon_lord') return BOSS_BGM_THEMES.moon_lord_epic;
  if (
    bossKind === 'twins' ||
    bossKind === 'wall_of_flesh' ||
    bossKind === 'destroyer' ||
    bossKind === 'skeletron_prime'
  ) {
    return BOSS_BGM_THEMES.boss_2;
  }
  if (
    bossKind === 'deerclops' ||
    bossKind === 'betsy' ||
    bossKind === 'pumpking' ||
    bossKind === 'mourning_wood' ||
    bossKind === 'ice_queen' ||
    bossKind === 'santa_nk1' ||
    bossKind === 'martian_saucer_boss'
  ) {
    return BOSS_BGM_THEMES.event_boss;
  }
  return BOSS_BGM_THEMES.boss_1;
}

/* ============================================================================
 * 2. 6-Material Differentiated Dig & Footstep SFX
 * ========================================================================== */

export type MaterialAudioKind =
  | 'dirt'
  | 'stone'
  | 'wood'
  | 'metal'
  | 'snow'
  | 'water';

export interface MaterialSfxSpec {
  material: MaterialAudioKind;
  action: 'dig' | 'step';
  freqHz: number;
  endFreqHz: number;
  durationSec: number;
  waveform: OscillatorType;
  gain: number;
}

export function classifyTileMaterial(tile: TileType): MaterialAudioKind {
  switch (tile) {
    case TileType.WaterTile:
    case TileType.HoneyTile:
    case TileType.ShimmerLiquid:
    case TileType.LavaTile:
      return 'water';
    case TileType.SnowBlock:
    case TileType.IceBlock:
    case TileType.FrozenIceBrick:
    case TileType.CloudBlock:
      return 'snow';
    case TileType.Wood:
    case TileType.TreeTrunk:
    case TileType.PalmTrunk:
    case TileType.LivingWood:
    case TileType.Platform:
    case TileType.Workbench:
    case TileType.Chair:
    case TileType.Bed:
    case TileType.Loom:
    case TileType.WeaponRack:
    case TileType.Mannequin:
      return 'wood';
    case TileType.CopperOre:
    case TileType.IronOre:
    case TileType.GoldOre:
    case TileType.DemoniteOre:
    case TileType.CrimtaneOre:
    case TileType.MythrilOre:
    case TileType.AdamantiteOre:
    case TileType.Hellstone:
    case TileType.Meteorite:
    case TileType.MinecartTrack:
    case TileType.IronAnvil:
    case TileType.MythrilAnvil:
    case TileType.Safe:
      return 'metal';
    case TileType.Stone:
    case TileType.Ebonstone:
    case TileType.Crimstone:
    case TileType.Pearlstone:
    case TileType.SandstoneBlock:
    case TileType.HardenedSandstone:
    case TileType.ObsidianBrick:
    case TileType.DungeonBrick:
    case TileType.LihzahrdBrick:
    case TileType.MarbleBlock:
    case TileType.GraniteBlock:
    case TileType.AetheriumBlock:
      return 'stone';
    default:
      return 'dirt';
  }
}

export function getMaterialSfxSpec(
  material: MaterialAudioKind,
  action: 'dig' | 'step',
): MaterialSfxSpec {
  const isDig = action === 'dig';
  switch (material) {
    case 'stone':
      return {
        material,
        action,
        freqHz: isDig ? 320 : 210,
        endFreqHz: isDig ? 150 : 120,
        durationSec: isDig ? 0.08 : 0.045,
        waveform: 'triangle',
        gain: isDig ? 0.14 : 0.06,
      };
    case 'wood':
      return {
        material,
        action,
        freqHz: isDig ? 240 : 175,
        endFreqHz: isDig ? 130 : 105,
        durationSec: isDig ? 0.075 : 0.04,
        waveform: 'sine',
        gain: isDig ? 0.13 : 0.055,
      };
    case 'metal':
      return {
        material,
        action,
        freqHz: isDig ? 880 : 620,
        endFreqHz: isDig ? 520 : 380,
        durationSec: isDig ? 0.11 : 0.05,
        waveform: 'square',
        gain: isDig ? 0.12 : 0.05,
      };
    case 'snow':
      return {
        material,
        action,
        freqHz: isDig ? 460 : 340,
        endFreqHz: isDig ? 260 : 180,
        durationSec: isDig ? 0.07 : 0.045,
        waveform: 'sine',
        gain: isDig ? 0.1 : 0.045,
      };
    case 'water':
      return {
        material,
        action,
        freqHz: isDig ? 540 : 420,
        endFreqHz: isDig ? 220 : 180,
        durationSec: isDig ? 0.12 : 0.07,
        waveform: 'sine',
        gain: isDig ? 0.12 : 0.06,
      };
    case 'dirt':
    default:
      return {
        material: 'dirt',
        action,
        freqHz: isDig ? 190 : 140,
        endFreqHz: isDig ? 95 : 80,
        durationSec: isDig ? 0.065 : 0.038,
        waveform: 'triangle',
        gain: isDig ? 0.12 : 0.05,
      };
  }
}

/** Plays a material-specific Web Audio sound when an AudioContext is available. */
export function playMaterialSfx(
  audioCtx: AudioContext | null | undefined,
  tile: TileType,
  action: 'dig' | 'step',
): MaterialSfxSpec {
  const spec = getMaterialSfxSpec(classifyTileMaterial(tile), action);
  if (!audioCtx || typeof audioCtx.createOscillator !== 'function') {
    return spec;
  }
  try {
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = spec.waveform;
    osc.frequency.setValueAtTime(spec.freqHz, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, spec.endFreqHz),
      now + spec.durationSec,
    );
    gain.gain.setValueAtTime(spec.gain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + spec.durationSec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + spec.durationSec);
  } catch {
    // Ignore autoplay-locked AudioContext errors cleanly.
  }
  return spec;
}
