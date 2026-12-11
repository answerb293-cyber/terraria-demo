import { SPACE_LAYER_MAX_Y, TILE_SIZE, UNDERWORLD_START_Y } from '../constants';
import { getBiomeAtTile } from '../render/parallax';
import type { GameState } from '../types';
import { isAnyExtraBossActive } from '../systems/ExtraBossesSystem';
import { isPointInMushroomBiome } from '../world/UndergroundGen';

type OscillatorKind = OscillatorType;

/** Master-bus low-pass cutoff while the player is on the surface. */
export const SURFACE_FILTER_CUTOFF_HZ = 18000;
/** Master-bus low-pass cutoff that muffles BGM and SFX underwater. */
export const UNDERWATER_FILTER_CUTOFF_HZ = 620;

export type BgmTrackId =
  | 'forest_day'
  | 'forest_night'
  | 'snow'
  | 'desert'
  | 'jungle'
  | 'ocean'
  | 'space'
  | 'underground'
  | 'underground_snow'
  | 'underground_desert'
  | 'underground_jungle'
  | 'underground_corruption'
  | 'mushroom'
  | 'corruption'
  | 'hallow'
  | 'underground_hallow'
  | 'dungeon'
  | 'underworld'
  | 'blood_moon'
  | 'boss_epic'
  | 'jungle_temple'
  | 'aether';

export interface BgmTrackMeta {
  readonly label: string;
  readonly accent: string;
  readonly mood: string;
}

export const BGM_TRACK_LABELS: Record<BgmTrackId, string> = {
  forest_day: '森林·白昼',
  forest_night: '森林·星夜',
  snow: '雪原·霜铃',
  desert: '炽热沙漠',
  jungle: '远古丛林',
  ocean: '碧海潮声',
  space: '星海苍穹',
  underground: '幽暗洞穴',
  underground_snow: '冰晶地窟',
  underground_desert: '幽沙地宫',
  underground_jungle: '幽暗密林',
  underground_corruption: '深渊腐化',
  mushroom: '荧光蘑菇地',
  corruption: '腐化之地',
  hallow: '神圣·仙境',
  underground_hallow: '水晶地窟',
  dungeon: '古老地牢',
  underworld: '烈焰地狱',
  blood_moon: '血月狂想',
  boss_epic: 'Boss 决战',
  jungle_temple: '神庙·古祭',
  aether: '以太·微光',
};

export const BGM_TRACK_META: Record<BgmTrackId, BgmTrackMeta> = {
  forest_day: {
    label: '森林·白昼',
    accent: '#4ade80',
    mood: '明快悠扬的林间冒险旋律',
  },
  forest_night: {
    label: '森林·星夜',
    accent: '#818cf8',
    mood: '静谧柔美的星夜小夜曲',
  },
  snow: {
    label: '雪原·霜铃',
    accent: '#7dd3fc',
    mood: '清脆晶莹的冬日冰铃圆舞',
  },
  desert: {
    label: '炽热沙漠',
    accent: '#fbbf24',
    mood: '异域弗里吉亚调式沙丘节拍',
  },
  jungle: {
    label: '远古丛林',
    accent: '#22c55e',
    mood: '灵动跳跃的热带雨林律动',
  },
  ocean: {
    label: '碧海潮声',
    accent: '#22d3ee',
    mood: '海风轻拂的阳光海岸五声调',
  },
  space: {
    label: '星海苍穹',
    accent: '#c084fc',
    mood: '空灵飘渺的利底亚高空星轨',
  },
  underground: {
    label: '幽暗洞穴',
    accent: '#94a3b8',
    mood: '深邃回响的滴水洞窟低吟',
  },
  underground_snow: {
    label: '冰晶地窟',
    accent: '#38bdf8',
    mood: '幽蓝回荡的极地冰川晶音',
  },
  underground_desert: {
    label: '幽沙地宫',
    accent: '#f59e0b',
    mood: '神秘紧迫的地下蚁穴迷宫节奏',
  },
  underground_jungle: {
    label: '幽暗密林',
    accent: '#10b981',
    mood: '潮湿深邃的地下蜂巢雨林鼓点',
  },
  underground_corruption: {
    label: '深渊腐化',
    accent: '#a855f7',
    mood: '压抑扭曲的深层暗影低鸣',
  },
  mushroom: {
    label: '荧光蘑菇地',
    accent: '#60a5fa',
    mood: '魔性欢快的泰拉瑞亚蓝菇电音',
  },
  corruption: {
    label: '腐化之地',
    accent: '#9333ea',
    mood: '诡谲不安的暗影蔓延进行曲',
  },
  hallow: {
    label: '神圣·仙境',
    accent: '#f472b6',
    mood: '梦幻明快的彩虹童话八音盒旋律',
  },
  underground_hallow: {
    label: '水晶地窟',
    accent: '#e879f9',
    mood: '迷幻闪烁的地下棱镜水晶竖琴',
  },
  dungeon: {
    label: '古老地牢',
    accent: '#cbd5e1',
    mood: '阴森古典的哥特风管风琴琶音',
  },
  underworld: {
    label: '烈焰地狱',
    accent: '#f97316',
    mood: '炽热沉重的熔岩深渊战鼓',
  },
  blood_moon: {
    label: '血月狂想',
    accent: '#f43f5e',
    mood: '猩红急促的血月夜袭惊悚曲',
  },
  boss_epic: {
    label: 'Boss 决战',
    accent: '#ef4444',
    mood: '燃情激昂的史诗决战交响',
  },
  jungle_temple: {
    label: '神庙·古祭',
    accent: '#d97706',
    mood: '古老神秘的玛雅神庙石鼓与长笛祭律',
  },
  aether: {
    label: '以太·微光',
    accent: '#d946ef',
    mood: '空灵梦幻的星河微光竖琴与空谷钟声',
  },
};

export type BgmStep = number | null;

export interface BgmPattern {
  bpm: number;
  wave: OscillatorKind;
  lead: BgmStep[];
  bass: BgmStep[];
  harmony?: BgmStep[];
  harmonyWave?: OscillatorKind;
  harmonyGain?: number;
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
 * Twenty-two hand-written 16-step loops: one lead motif, one harmony/arp voice
 * and one bass line per theme. Every biome keeps its own scale, tempo and
 * waveform so the soundtrack reads instantly without any audio assets.
 */
const BGM_PATTERNS: Record<BgmTrackId, BgmPattern> = {
  forest_day: {
    bpm: 112,
    wave: 'square',
    lead: melody(72, 76, 79, 76, 81, 79, 76, 74, 72, 74, 76, 79, 84, 81, 79, 76),
    harmony: melody(60, 64, 67, 64, 69, 67, 64, 62, 60, 62, 64, 67, 72, 69, 67, 64),
    harmonyWave: 'sine',
    harmonyGain: 0.16,
    bass: melody(48, null, 55, null, 45, null, 52, null, 41, null, 48, null, 43, null, 55, null),
  },
  forest_night: {
    bpm: 78,
    wave: 'triangle',
    lead: melody(69, 72, 76, 72, 74, 72, 69, 67, 69, 72, 76, 79, 76, 72, 69, null),
    harmony: melody(57, 60, 64, 60, 62, 60, 57, 55, 57, 60, 64, 67, 64, 60, 57, null),
    harmonyWave: 'sine',
    harmonyGain: 0.15,
    bass: melody(45, null, 52, null, 41, null, 48, null, 43, null, 50, null, 45, null, 52, null),
  },
  snow: {
    bpm: 98,
    wave: 'triangle',
    lead: melody(77, 80, 84, 82, 79, 77, 75, 72, 80, 84, 87, 84, 80, 79, 77, 75),
    harmony: melody(96, null, 99, null, 101, null, 103, null, 101, null, 99, null, 96, null, 99, null),
    harmonyWave: 'sine',
    harmonyGain: 0.12,
    bass: melody(41, null, 48, null, 44, null, 48, null, 39, null, 46, null, 41, null, 44, null),
  },
  desert: {
    bpm: 118,
    wave: 'square',
    lead: melody(74, 75, 78, 79, 81, 82, 84, 82, 81, 79, 78, 75, 74, 78, 81, 74),
    harmony: melody(62, 63, 66, 67, 69, 70, 72, 70, 69, 67, 66, 63, 62, 66, 69, 62),
    harmonyWave: 'triangle',
    harmonyGain: 0.18,
    bass: melody(38, 38, 39, 38, 42, 38, 38, 39, 38, 38, 42, 43, 38, 39, 38, 38),
  },
  jungle: {
    bpm: 124,
    wave: 'triangle',
    lead: melody(76, null, 79, 81, null, 83, 86, null, 81, 79, null, 76, 74, 76, 79, null),
    harmony: melody(64, null, 67, null, 69, 71, null, 69, 67, null, 64, null, 62, 64, null, 67),
    harmonyWave: 'square',
    harmonyGain: 0.16,
    bass: melody(40, null, null, 47, null, 45, null, null, 40, null, 43, null, 45, null, 47, null),
  },
  ocean: {
    bpm: 88,
    wave: 'triangle',
    lead: melody(67, 69, 71, 74, 76, 74, 71, 69, 67, 71, 74, 79, 76, 74, 71, 69),
    harmony: melody(79, 81, 83, 86, 88, 86, 83, 81, 79, 83, 86, 91, 88, 86, 83, 81),
    harmonyWave: 'sine',
    harmonyGain: 0.13,
    bass: melody(43, null, 50, null, 47, null, 50, null, 43, null, 47, null, 38, null, 43, null),
  },
  space: {
    bpm: 74,
    wave: 'sine',
    lead: melody(77, 81, 83, 84, 86, 88, 84, 81, 79, 77, 74, 72, 74, 77, 81, 77),
    harmony: melody(65, null, 69, null, 72, null, 76, null, 74, null, 72, null, 69, null, 65, null),
    harmonyWave: 'triangle',
    harmonyGain: 0.15,
    bass: melody(41, null, null, null, 48, null, null, null, 43, null, null, null, 47, null, null, null),
  },
  underground: {
    bpm: 104,
    wave: 'sine',
    lead: melody(84, null, 88, null, 91, 88, 84, null, 79, null, 84, null, 88, 91, 88, null),
    harmony: melody(72, null, 76, null, 79, 76, 72, null, 67, null, 72, null, 76, 79, 76, null),
    harmonyWave: 'triangle',
    harmonyGain: 0.16,
    bass: melody(36, null, null, 36, 41, null, null, 41, 43, null, null, 43, 38, null, null, 38),
  },
  underground_snow: {
    bpm: 92,
    wave: 'sine',
    lead: melody(85, 88, 92, 96, 92, 88, 85, 84, 80, 84, 88, 92, 88, 85, 84, 80),
    harmony: melody(73, null, 76, null, 80, null, 76, null, 68, null, 73, null, 76, null, 80, null),
    harmonyWave: 'sine',
    harmonyGain: 0.12,
    bass: melody(37, null, null, 44, null, null, 37, null, 35, null, null, 42, null, null, 37, null),
  },
  underground_desert: {
    bpm: 126,
    wave: 'square',
    lead: melody(74, 75, 77, 74, 75, 77, 79, 77, 75, 74, 70, 69, 70, 74, 75, 74),
    harmony: melody(62, 63, 65, 62, 63, 65, 67, 65, 63, 62, 70, 69, 70, 62, 63, 62),
    harmonyWave: 'sawtooth',
    harmonyGain: 0.15,
    bass: melody(38, 38, 39, 41, 38, 39, 38, 41, 38, 38, 39, 38, 41, 39, 38, 38),
  },
  underground_jungle: {
    bpm: 114,
    wave: 'triangle',
    lead: melody(71, 74, 76, 78, 81, 78, 76, 74, 71, 73, 74, 76, 78, 76, 74, 71),
    harmony: melody(59, 62, 66, 71, 66, 62, 59, 62, 66, 69, 66, 62, 59, 62, 66, 71),
    harmonyWave: 'triangle',
    harmonyGain: 0.14,
    bass: melody(35, null, 42, null, 47, null, 42, null, 35, null, 38, null, 42, null, 47, null),
  },
  underground_corruption: {
    bpm: 102,
    wave: 'sawtooth',
    lead: melody(73, 72, 71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60, 59, 58),
    harmony: melody(49, null, 48, null, 47, null, 46, null, 45, null, 44, null, 43, null, 42, null),
    harmonyWave: 'sawtooth',
    harmonyGain: 0.16,
    bass: melody(37, 36, 35, 34, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 25, 26),
  },
  mushroom: {
    bpm: 132,
    wave: 'square',
    lead: melody(79, null, 83, 86, null, 83, 81, null, 79, 76, 74, null, 79, 83, 81, 79),
    harmony: melody(67, 67, null, 71, null, 74, 71, null, 67, 67, null, 71, null, 74, 71, null),
    harmonyWave: 'sawtooth',
    harmonyGain: 0.17,
    bass: melody(43, 43, null, 47, 50, null, 47, 43, 43, 43, null, 47, 50, 52, 50, 47),
  },
  corruption: {
    bpm: 90,
    wave: 'sawtooth',
    lead: melody(60, 61, 60, 58, 60, 63, 61, 60, 56, 58, 60, 61, 63, 61, 60, 58),
    harmony: melody(54, 55, 54, 53, 54, 57, 55, 54, 50, 52, 54, 55, 57, 55, 54, 52),
    harmonyWave: 'triangle',
    harmonyGain: 0.14,
    bass: melody(36, 37, 36, 35, 36, 37, 36, 34, 32, 33, 32, 31, 36, 35, 34, 33),
  },
  hallow: {
    bpm: 122,
    wave: 'triangle',
    lead: melody(77, 81, 84, 81, 79, 76, 74, 76, 77, 79, 81, 84, 86, 84, 81, 79),
    harmony: melody(96, null, 100, null, 103, null, 100, null, 98, null, 96, null, 100, null, 103, null),
    harmonyWave: 'sine',
    harmonyGain: 0.13,
    bass: melody(41, null, 48, 41, 45, null, 48, 45, 46, null, 48, 46, 41, null, 48, 43),
  },
  underground_hallow: {
    bpm: 108,
    wave: 'sine',
    lead: melody(81, null, 84, 86, 88, null, 86, 84, 79, null, 83, 86, 81, null, 79, 76),
    harmony: melody(93, 96, 100, 96, 93, 98, 100, 98, 91, 95, 98, 95, 88, 91, 95, 91),
    harmonyWave: 'triangle',
    harmonyGain: 0.14,
    bass: melody(33, 33, null, 45, null, 33, 40, null, 36, 36, null, 48, null, 43, 31, null),
  },
  dungeon: {
    bpm: 96,
    wave: 'sawtooth',
    lead: melody(62, 65, 69, 74, 72, 69, 65, 62, 60, 62, 65, 69, 72, 69, 65, 62),
    harmony: melody(50, 53, 57, 62, 60, 57, 53, 50, 48, 50, 53, 57, 60, 57, 53, 50),
    harmonyWave: 'square',
    harmonyGain: 0.14,
    bass: melody(38, null, 45, null, 36, null, 43, null, 34, null, 41, null, 38, null, 45, null),
  },
  underworld: {
    bpm: 116,
    wave: 'sawtooth',
    lead: melody(64, 65, 67, 68, 67, 65, 64, 63, 64, 67, 71, 72, 71, 67, 65, 64),
    harmony: melody(52, 53, 55, 56, 55, 53, 52, 51, 52, 55, 59, 60, 59, 55, 53, 52),
    harmonyWave: 'square',
    harmonyGain: 0.14,
    bass: melody(40, 40, 41, 41, 43, 43, 45, 45, 47, 47, 48, 48, 43, 43, 40, 40),
  },
  blood_moon: {
    bpm: 136,
    wave: 'sawtooth',
    lead: melody(79, 81, 82, 84, 86, 87, 90, 87, 86, 84, 82, 81, 79, 78, 79, 81),
    harmony: melody(67, 70, 74, 79, 74, 70, 67, 66, 67, 70, 74, 78, 74, 70, 67, 66),
    harmonyWave: 'square',
    harmonyGain: 0.16,
    bass: melody(43, 43, 39, 38, 43, 46, 43, 38, 43, 43, 39, 38, 43, 46, 43, 38),
  },
  boss_epic: {
    bpm: 156,
    wave: 'square',
    lead: melody(76, 79, 83, 79, 88, 86, 83, 79, 76, 79, 83, 86, 88, 91, 88, 83),
    harmony: melody(64, 67, 71, 67, 72, 71, 67, 64, 64, 67, 71, 74, 76, 79, 76, 71),
    harmonyWave: 'sawtooth',
    harmonyGain: 0.18,
    bass: melody(40, 40, 40, 40, 36, 36, 36, 36, 38, 38, 38, 38, 35, 35, 35, 35),
  },
  jungle_temple: {
    bpm: 84,
    wave: 'triangle',
    lead: melody(74, null, 75, 77, null, 79, 77, 75, 74, null, 70, 72, 74, 77, 75, null),
    harmony: melody(50, null, 50, null, 57, null, 50, null, 48, null, 48, null, 55, null, 48, null),
    harmonyWave: 'square',
    harmonyGain: 0.15,
    bass: melody(38, 38, null, 41, null, 38, 38, null, 36, 36, null, 39, null, 36, 43, null),
  },
  aether: {
    bpm: 68,
    wave: 'sine',
    lead: melody(76, null, 79, null, 83, 86, null, 83, 81, null, 76, null, 74, 76, 79, null),
    harmony: melody(88, null, 91, null, 95, null, 98, null, 93, null, 88, null, 86, null, 91, null),
    harmonyWave: 'triangle',
    harmonyGain: 0.13,
    bass: melody(40, null, null, null, 47, null, null, null, 45, null, null, null, 38, null, null, null),
  },
};

/** Read-only view of a theme's 16-step three-voice sketch. */
export function getBgmTrackPattern(track: BgmTrackId): Readonly<BgmPattern> {
  return BGM_PATTERNS[track];
}

/**
 * Picks the background theme for the current game state. Priority is
 * deliberately fixed: world-ending events and bosses first, then the deeper
 * and more specific biomes, with the forest loop as the calm fallback.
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
    state.brainBoss?.active ||
    isAnyExtraBossActive(state)
  ) {
    return 'boss_epic';
  }

  // Blood moons get their own gothic chase cue rather than the epic boss theme.
  if (state.invasion?.active && state.invasion.kind === 'blood_moon') {
    return 'blood_moon';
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

  // Glowing mushroom groves override the generic cave theme even though they
  // live underground, so their playful motif is always audible inside.
  if (isPointInMushroomBiome(world, playerTx, playerTy)) {
    return 'mushroom';
  }

  // Space / floating-island layer: only tall worlds have a real sky band.
  if (world.height >= 400 && playerTy <= SPACE_LAYER_MAX_Y) {
    return 'space';
  }

  const biome = getBiomeAtTile(world, playerTx, playerTy);
  if (biome === 'jungle_temple') {
    return 'jungle_temple';
  }
  if (biome === 'aether') {
    return 'aether';
  }
  if (biome === 'ocean') {
    return 'ocean';
  }
  if (
    biome === 'underground_corruption' &&
    world.hardmodeCorruptionUnlocked === true
  ) {
    return 'underground_corruption';
  }
  if (biome === 'underground_snow') {
    return 'underground_snow';
  }
  if (biome === 'underground_desert') {
    return 'underground_desert';
  }
  if (biome === 'underground_jungle') {
    return 'underground_jungle';
  }
  if (biome === 'snow') {
    return 'snow';
  }
  if (biome === 'desert') {
    return 'desert';
  }
  if (biome === 'jungle') {
    return 'jungle';
  }
  if (biome === 'hallow') {
    return 'hallow';
  }
  if (biome === 'underground_hallow') {
    return 'underground_hallow';
  }
  if (biome === 'crimson') {
    // Reuse the low, oppressive corruption cue for the Crimson ambience.
    return 'corruption';
  }
  if (biome === 'corruption') {
    return 'corruption';
  }

  // Generic cave theme for any non-specialised underground column.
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
  private masterFilter: BiquadFilterNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgmStep = 0;
  private bgmTimer = 0;
  private bgmFadeUntil = 0;
  private underwaterMuffled = false;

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

  /** Agile yoyo string slicing the air: bright triangle glide + airy hiss. */
  playYoyoThrow(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 520, 880, 0.1, 'triangle', 0.06);
      this.filteredNoise(ctx, 0.14, 0.035, 'highpass', 3200, 5200, 0.01);
    });
  }

  /** High, curling boomerang whistle that bends out and back again. */
  playBoomerangWhoosh(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 360, 640, 0.16, 'sine', 0.05);
      this.tone(ctx, 640, 420, 0.18, 'triangle', 0.045, 0.1);
      this.filteredNoise(ctx, 0.2, 0.04, 'bandpass', 1400, 2600, 0.03);
    });
  }

  /** Low metallic chain whirl: sawtooth rumble plus mid-band clatter. */
  playFlailSpin(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 140, 220, 0.22, 'sawtooth', 0.05);
      this.filteredNoise(ctx, 0.2, 0.045, 'bandpass', 1200, 1800);
      this.noise(ctx, 0.1, 0.025, 2600, 0.06);
    });
  }

  /** Heavy flail head slamming the ground: deep square drop + impact dust. */
  playFlailImpact(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.noise(ctx, 0.22, 0.11, 260);
      this.tone(ctx, 180, 48, 0.24, 'square', 0.09);
    });
  }

  /** Dry wooden door swinging open with a creak and a latch click. */
  playDoorOpen(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 280, 440, 0.16, 'triangle', 0.055);
      this.filteredNoise(ctx, 0.1, 0.04, 'bandpass', 900, 1600);
    });
  }

  /** Sturdy wooden door thudding shut: falling pitch + short low knock. */
  playDoorClose(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.noise(ctx, 0.1, 0.07, 420);
      this.tone(ctx, 340, 130, 0.14, 'square', 0.07);
    });
  }

  /** Gentle dreamy harp arpeggio (C5-E5-G5-B5) drifting off to sleep. */
  playBedSleep(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 987.77];
      notes.forEach((frequency, index) => {
        this.tone(ctx, frequency, frequency, 0.55, 'sine', 0.05, index * 0.14);
      });
    });
  }

  /** Classic treasure chest lid creaking up with a tiny metallic click. */
  playChestOpen(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.tone(ctx, 240, 520, 0.18, 'triangle', 0.06);
      this.tone(ctx, 1480, 1480, 0.05, 'square', 0.03, 0.16);
      this.filteredNoise(ctx, 0.08, 0.03, 'bandpass', 1800, 2400, 0.14);
    });
  }

  /** Chest lid settling shut: soft low knock with a muted wooden body. */
  playChestClose(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.noise(ctx, 0.08, 0.055, 700);
      this.tone(ctx, 420, 180, 0.12, 'triangle', 0.065);
    });
  }

  /** Iconic anvil "clang!": three ringing metal partials plus spark hiss. */
  playReforgeAnvil(): void {
    this.safe(() => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const partials = [
        { hz: 1240, gain: 0.075, delay: 0 },
        { hz: 2480, gain: 0.05, delay: 0.012 },
        { hz: 3720, gain: 0.032, delay: 0.024 },
      ];
      for (const partial of partials) {
        this.tone(
          ctx,
          partial.hz,
          partial.hz * 0.985,
          0.42,
          'sine',
          partial.gain,
          partial.delay,
        );
      }
      this.filteredNoise(ctx, 0.06, 0.035, 'highpass', 4200, 6000);
    });
  }

  /**
   * Routes every voice through the master low-pass filter, smoothly sweeping
   * the cutoff between the bright surface bus and the muffled underwater bus.
   * Safe to call before the AudioContext exists (Node / headless tests).
   */
  setUnderwaterMuffle(underwater: boolean): void {
    this.underwaterMuffled = underwater;
    const ctx = this.ctx;
    const filter = this.masterFilter;
    if (!ctx || !filter) {
      return;
    }
    try {
      const now = ctx.currentTime;
      const targetHz = underwater
        ? UNDERWATER_FILTER_CUTOFF_HZ
        : SURFACE_FILTER_CUTOFF_HZ;
      filter.frequency.setTargetAtTime(targetHz, now, 0.08);
      const master = this.master;
      if (master) {
        master.gain.setTargetAtTime(underwater ? 0.27 : 0.32, now, 0.08);
      }
    } catch {
      // Minimal Web Audio shims may reject automation; state still updates.
    }
  }

  /** True while the master bus is muffled for being underwater. */
  isUnderwaterMuffled(): boolean {
    return this.underwaterMuffled;
  }

  /** The cutoff the master bus is targeting (620 underwater, 18000 on land). */
  getUnderwaterFilterCutoffHz(): number {
    return this.underwaterMuffled
      ? UNDERWATER_FILTER_CUTOFF_HZ
      : SURFACE_FILTER_CUTOFF_HZ;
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
      // Duck the old loop and ease the new one back in, so switching themes
      // never produces a click. No-ops safely when Web Audio is unavailable.
      this.startBgmFade();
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
    const pattern = getBgmTrackPattern(track);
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
    const index = step % BGM_STEPS;
    const lead = pattern.lead[index] ?? null;
    const harmony = pattern.harmony?.[index] ?? null;
    const bass = pattern.bass[index] ?? null;
    if (lead !== null) {
      this.bgmTone(ctx, lead, stepDuration * 0.82, pattern.wave, 0.5);
    }
    if (harmony !== null) {
      this.bgmTone(
        ctx,
        harmony,
        stepDuration * 1.2,
        pattern.harmonyWave ?? 'sine',
        pattern.harmonyGain ?? 0.24,
      );
    }
    if (bass !== null) {
      this.bgmTone(ctx, bass, stepDuration * 1.7, 'triangle', 0.34, 0.006);
    }
  }

  /** Brief crossfade used whenever the selected theme changes. */
  private startBgmFade(): void {
    const bgmGain = this.bgmGain;
    const ctx = this.ctx;
    const target = this.muted || this.bgmMuted ? 0 : BGM_GAIN;
    if (!bgmGain) return;
    try {
      if (ctx) {
        const now = ctx.currentTime;
        bgmGain.gain.cancelScheduledValues(now);
        bgmGain.gain.setValueAtTime(
          Math.max(0.0001, bgmGain.gain.value),
          now,
        );
        bgmGain.gain.setTargetAtTime(0.0001, now, 0.012);
        bgmGain.gain.setTargetAtTime(target, now + 0.04, 0.08);
        this.bgmFadeUntil = now + 0.35;
      } else {
        bgmGain.gain.value = target;
        this.bgmFadeUntil = 0;
      }
    } catch {
      this.bgmFadeUntil = 0;
      try {
        bgmGain.gain.value = target;
      } catch {
        // Audio is strictly cosmetic; keep the game running.
      }
    }
  }

  private applyBgmVolume(): void {
    if (!this.bgmGain) return;
    const target = this.muted || this.bgmMuted ? 0 : BGM_GAIN;
    try {
      if (this.ctx) {
        // Do not stomp on the crossfade automation scheduled on track change.
        if (target > 0 && this.ctx.currentTime < this.bgmFadeUntil) {
          return;
        }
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
    master.gain.value = this.underwaterMuffled ? 0.27 : 0.32;
    // Every BGM voice and SFX flows through this single low-pass bus, so the
    // underwater muffle never has to touch individual sound nodes.
    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = this.underwaterMuffled
      ? UNDERWATER_FILTER_CUTOFF_HZ
      : SURFACE_FILTER_CUTOFF_HZ;
    masterFilter.Q.value = 0.85;
    master.connect(masterFilter);
    masterFilter.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    this.masterFilter = masterFilter;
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

  /**
   * Noise burst through a configurable filter (highpass / bandpass), used for
   * airy hisses, metallic clatter and bright sparkle layers that the plain
   * low-pass `noise` helper cannot express.
   */
  private filteredNoise(
    ctx: AudioContext,
    duration: number,
    volume: number,
    filterType: BiquadFilterType,
    fromHz: number,
    toHz: number,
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
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(20, fromHz), start);
    if (Math.abs(toHz - fromHz) > 0.5) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, toHz),
        end,
      );
    }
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
