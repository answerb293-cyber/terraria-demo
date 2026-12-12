/**
 * v2.24.0 — Classic 16-bit Terraria humanoid pixel art.
 *
 * Every character shares an 18×26 hard-pixel humanoid frame: a large head,
 * three-step hair, a crisp 2×2 eye (white column + dark pupil column), layered
 * torso, swinging arms and four alternating walk keys plus one airborne key.
 * The ASCII matrices are authored with a one-pixel transparent border; the
 * engine adds the final non-chaining `#141016` outline.
 */

import type { GameState, ItemId, NpcEntity, NpcKind, PlayerState } from '../types';
import {
  drawPixelSprite,
  drawRasterizedPixelBuffer,
  getCachedPixelSprite,
  rasterizePixelGrid,
  type PixelPalette,
  type PixelSpriteGrid,
} from './PixelArtSpriteEngine';

export const HUMANOID_SPRITE_WIDTH = 18;
export const HUMANOID_SPRITE_HEIGHT = 26;
export const HUMANOID_WALK_FRAME_COUNT = 4;

const npcKindList: readonly NpcKind[] = [
  'guide',
  'merchant',
  'old_man',
  'nurse',
  'demolitionist',
  'dryad',
  'arms_dealer',
  'goblin_tinkerer',
  'wizard',
  'mechanic',
  'angler',
  'witch_doctor',
  'steampunker',
  'dye_trader',
  'clothier',
  'tavernkeep',
];

const DEFAULT_EYE_WHITE = '#f8fafc';
const DEFAULT_EYE_PUPIL = '#1f2937';

export interface HumanoidPaletteColors {
  readonly skin: string;
  readonly skinHighlight: string;
  readonly skinShadow: string;
  readonly hair: string;
  readonly hairHighlight: string;
  readonly hairShadow: string;
  readonly shirt: string;
  readonly shirtHighlight: string;
  readonly shirtShadow: string;
  readonly pants: string;
  readonly pantsHighlight: string;
  readonly pantsShadow: string;
  readonly boots: string;
  readonly bootsHighlight: string;
  readonly accent: string;
  readonly accentDark: string;
}

export interface HumanoidPixelProfile extends HumanoidPaletteColors {
  /** Stable key (`NpcKind` or player armour id). */
  readonly id: string;
  readonly label: string;
  /** Human-readable accessory summary used by tests / tooling. */
  readonly headwear: string;
  readonly accessory: string;
  /** Convenience aliases for art-tooling / test readability. */
  readonly hairColor: string;
  readonly clothingColor: string;
  readonly eyeWhite: string;
  readonly eyePupil: string;
  readonly walkFrames: readonly PixelSpriteGrid[];
  /** Alias for tooling that prefers the grid terminology. */
  readonly walkGrids: readonly PixelSpriteGrid[];
  readonly jumpFrame: PixelSpriteGrid;
  readonly jumpGrid: PixelSpriteGrid;
  /** All five animation keys: four walks followed by the airborne pose. */
  readonly frames: readonly PixelSpriteGrid[];
  readonly palette: PixelPalette;
}

interface NpcProfileSpec {
  readonly kind: NpcKind;
  readonly label: string;
  readonly headwear: string;
  readonly accessory: string;
  readonly colors: HumanoidPaletteColors;
  readonly overlay: readonly string[];
}

interface PlayerProfileSpec {
  readonly id: string;
  readonly label: string;
  readonly headwear: string;
  readonly accessory: string;
  readonly colors: HumanoidPaletteColors;
  readonly overlay: readonly string[];
}

/* -------------------------------------------------------------------------- */
/* Matrix construction                                                        */
/* -------------------------------------------------------------------------- */

type PixelMatrix = string[][];

function blankMatrix(): PixelMatrix {
  return Array.from({ length: HUMANOID_SPRITE_HEIGHT }, () =>
    Array.from({ length: HUMANOID_SPRITE_WIDTH }, () => '.'),
  );
}

function setPixel(matrix: PixelMatrix, x: number, y: number, char: string): void {
  if (x < 0 || y < 0 || x >= HUMANOID_SPRITE_WIDTH || y >= HUMANOID_SPRITE_HEIGHT) {
    return;
  }
  matrix[y]![x] = char;
}

function fillRect(
  matrix: PixelMatrix,
  x: number,
  y: number,
  width: number,
  height: number,
  char: string,
): void {
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      setPixel(matrix, px, py, char);
    }
  }
}

/** Writes only non-`.` overlay cells so overlays compose over the base body. */
function applyOverlay(matrix: PixelMatrix, overlay: readonly string[]): void {
  // Row 0 is reserved as transparent outline padding. Overlay art authored on
  // that row is dropped rather than clipping the silhouette's top outline.
  for (let y = 1; y < overlay.length && y < HUMANOID_SPRITE_HEIGHT; y += 1) {
    const row = overlay[y] ?? '';
    for (let x = 0; x < row.length && x < HUMANOID_SPRITE_WIDTH; x += 1) {
      const char = row[x];
      if (char && char !== '.' && char !== ' ') {
        setPixel(matrix, x, y, char);
      }
    }
  }
}

const BASE_HEAD_ROWS: readonly string[] = [
  '..................',
  '....RRRRRRRR......',
  '...RRQQQQQQRR.....',
  '...RRQQQQQQRR.....',
  '...RRRRRRRRRR.....',
  '...RRSSSSSSRR.....',
  '...RRSSSSWKSSRR...',
  '...RRSSSSWKSSRR...',
  '...RRSSSSSSSSRR...',
  '...RRSSSDSDSSRR...',
  '....RSSSSSSSR.....',
];

function paintHead(matrix: PixelMatrix): void {
  for (let y = 0; y < BASE_HEAD_ROWS.length; y += 1) {
    const row = BASE_HEAD_ROWS[y] ?? '';
    for (let x = 0; x < row.length; x += 1) {
      const char = row[x];
      if (char && char !== '.') {
        setPixel(matrix, x, y, char);
      }
    }
  }
}

/**
 * Builds a complete humanoid pose. `pose` 0..3 are the classic walk keys
 * (stand / left / reset / right); `pose` -1 is the airborne tuck.
 *
 * Layer order mirrors a hand-painted sprite: far arm & leg, near leg, torso,
 * belt, near arm. Every limb is one integer pixel-step apart so no frame
 * smears or interpolates.
 */
function buildHumanoidPose(pose: number): PixelMatrix {
  const matrix = blankMatrix();
  paintHead(matrix);

  const airborne = pose < 0;
  const p = airborne ? 0 : pose % HUMANOID_WALK_FRAME_COUNT;
  const armSwing = [0, -1, 0, 1][p] ?? 0;
  const legSwing = [0, 1, 0, -1][p] ?? 0;

  if (airborne) {
    // Far arm raised behind the shoulder.
    fillRect(matrix, 2, 10, 2, 5, 'N');
    fillRect(matrix, 2, 15, 2, 2, 'D');
    // Tucked far leg + boot.
    fillRect(matrix, 11, 16, 3, 5, 'V');
    fillRect(matrix, 10, 21, 4, 2, 'O');
    setPixel(matrix, 10, 21, 'I');
  } else {
    const backArmX = 2 - armSwing;
    fillRect(matrix, backArmX, 12, 2, 3, 'N');
    fillRect(matrix, backArmX, 15, 2, 2, 'D');

    const backLegX = 10 - legSwing;
    fillRect(matrix, backLegX, 16, 3, 7, 'V');
    fillRect(matrix, backLegX - 1, 23, 4, 2, 'O');
    setPixel(matrix, backLegX - 1, 23, 'I');
  }

  // Near leg first; torso then covers the hip seam.
  if (airborne) {
    fillRect(matrix, 4, 16, 3, 4, 'P');
    fillRect(matrix, 3, 20, 5, 2, 'O');
    setPixel(matrix, 4, 20, 'I');
  } else {
    const nearLegX = 5 + legSwing;
    fillRect(matrix, nearLegX, 16, 3, 7, 'P');
    setPixel(matrix, nearLegX, 17, 'U');
    setPixel(matrix, nearLegX, 18, 'U');
    fillRect(matrix, nearLegX - 1, 23, 4, 2, 'O');
    setPixel(matrix, nearLegX - 1, 23, 'I');
  }

  // Torso with a high shoulder line and tapered waist.
  fillRect(matrix, 5, 11, 8, 1, 'B');
  fillRect(matrix, 4, 12, 10, 4, 'B');
  fillRect(matrix, 5, 12, 7, 1, 'L');
  fillRect(matrix, 4, 15, 10, 1, 'A');
  setPixel(matrix, 8, 15, 'Y');
  setPixel(matrix, 9, 15, 'Y');
  fillRect(matrix, 4, 16, 10, 1, 'P');

  // Front arm swings opposite the front leg.
  if (airborne) {
    fillRect(matrix, 14, 10, 2, 5, 'B');
    fillRect(matrix, 14, 15, 2, 2, 'H');
  } else {
    const frontArmX = 14 + armSwing;
    fillRect(matrix, frontArmX, 12, 2, 3, 'B');
    setPixel(matrix, frontArmX, 12, 'L');
    fillRect(matrix, frontArmX, 15, 2, 2, 'H');
  }

  // Collar / neck seam detail.
  setPixel(matrix, 8, 11, 'C');
  setPixel(matrix, 9, 11, 'C');
  return matrix;
}

function matrixToGrid(matrix: PixelMatrix): PixelSpriteGrid {
  return {
    width: HUMANOID_SPRITE_WIDTH,
    height: HUMANOID_SPRITE_HEIGHT,
    rows: matrix.map((row) => row.join('')),
  };
}

function buildFrames(overlay: readonly string[]): {
  walkFrames: readonly PixelSpriteGrid[];
  jumpFrame: PixelSpriteGrid;
} {
  const walkFrames: PixelSpriteGrid[] = [];
  for (let pose = 0; pose < HUMANOID_WALK_FRAME_COUNT; pose += 1) {
    const matrix = buildHumanoidPose(pose);
    applyOverlay(matrix, overlay);
    walkFrames.push(matrixToGrid(matrix));
  }
  const jump = buildHumanoidPose(-1);
  applyOverlay(jump, overlay);
  return { walkFrames, jumpFrame: matrixToGrid(jump) };
}

function makePalette(
  colors: HumanoidPaletteColors,
  eyeWhite: string,
  eyePupil: string,
): PixelPalette {
  return {
    S: colors.skin,
    H: colors.skinHighlight,
    D: colors.skinShadow,
    R: colors.hair,
    Q: colors.hairHighlight,
    T: colors.hairShadow,
    W: eyeWhite,
    K: eyePupil,
    B: colors.shirt,
    L: colors.shirtHighlight,
    N: colors.shirtShadow,
    P: colors.pants,
    U: colors.pantsHighlight,
    V: colors.pantsShadow,
    O: colors.boots,
    I: colors.bootsHighlight,
    A: colors.accent,
    C: colors.accentDark,
    Y: '#facc15',
    X: '#dc2626',
    Z: '#f8fafc',
    G: '#7dd3fc',
    M: '#94a3b8',
    E: '#34d399',
    F: '#fb923c',
    J: '#1e293b',
  };
}

function makeProfile(
  id: string,
  label: string,
  headwear: string,
  accessory: string,
  colors: HumanoidPaletteColors,
  overlay: readonly string[],
  eyeWhite = DEFAULT_EYE_WHITE,
  eyePupil = DEFAULT_EYE_PUPIL,
): HumanoidPixelProfile {
  const frames = buildFrames(overlay);
  return {
    id,
    label,
    headwear,
    accessory,
    hairColor: colors.hair,
    clothingColor: colors.shirt,
    ...colors,
    eyeWhite,
    eyePupil,
    walkFrames: frames.walkFrames,
    walkGrids: frames.walkFrames,
    jumpFrame: frames.jumpFrame,
    jumpGrid: frames.jumpFrame,
    frames: [...frames.walkFrames, frames.jumpFrame],
    palette: makePalette(colors, eyeWhite, eyePupil),
  };
}

/* -------------------------------------------------------------------------- */
/* The sixteen town NPCs                                                      */
/* -------------------------------------------------------------------------- */

const GUIDE_SPEC: NpcProfileSpec = {
  kind: 'guide',
  label: '向导',
  headwear: '经典棕色短刺发',
  accessory: '灰绿衬衫、深灰长裤、棕靴',
  colors: {
    skin: '#e8bb8b',
    skinHighlight: '#f6cfa9',
    skinShadow: '#c98f63',
    hair: '#5b371f',
    hairHighlight: '#8a5a2b',
    hairShadow: '#2f1b0e',
    shirt: '#2f7d4d',
    shirtHighlight: '#4fa96b',
    shirtShadow: '#1f5c38',
    pants: '#4b5563',
    pantsHighlight: '#6b7280',
    pantsShadow: '#374151',
    boots: '#78350f',
    bootsHighlight: '#a16207',
    accent: '#8a5a2b',
    accentDark: '#4a2f1d',
  },
  overlay: [
    '.....R...RR.......',
    '....RRR.RRRR......',
    '...RRQRRRRQRR.....',
    '...RQQQQQQQQR.....',
    '...RRRRRRRRRR.....',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '........Y.........',
    '........Y.........',
    '........Y.........',
  ],
};

const NURSE_SPEC: NpcProfileSpec = {
  kind: 'nurse',
  label: '护士',
  headwear: '白色红十字护士帽',
  accessory: '金色高马尾、纯白护士裙、白鞋',
  colors: {
    skin: '#f3c9a4',
    skinHighlight: '#ffe1c2',
    skinShadow: '#d8a178',
    hair: '#c47a1b',
    hairHighlight: '#fbbf24',
    hairShadow: '#8a4e0e',
    shirt: '#f8fafc',
    shirtHighlight: '#ffffff',
    shirtShadow: '#cbd5e1',
    pants: '#e2e8f0',
    pantsHighlight: '#f8fafc',
    pantsShadow: '#94a3b8',
    boots: '#e2e8f0',
    bootsHighlight: '#ffffff',
    accent: '#ef8fb5',
    accentDark: '#be185d',
  },
  overlay: [
    '.....ZZZZZZ.......',
    '....ZZZXXZZZ......',
    '....ZZZXXZZZ......',
    '...RRZZZZZZRR.....',
    '...RRQQQQQQRR.....',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..................',
    '........XX........',
    '.......XXXX.......',
    '........XX........',
  ],
};

const DRYAD_SPEC: NpcProfileSpec = {
  kind: 'dryad',
  label: '树妖',
  headwear: '飘逸翠绿长发',
  accessory: '自然藤蔓绿装、赤足',
  colors: {
    skin: '#b9d98b',
    skinHighlight: '#d6eca9',
    skinShadow: '#88b05c',
    hair: '#16803c',
    hairHighlight: '#4ade80',
    hairShadow: '#0a4f27',
    shirt: '#2f8f4e',
    shirtHighlight: '#5ecb7b',
    shirtShadow: '#1c6136',
    pants: '#256b3a',
    pantsHighlight: '#3f9b53',
    pantsShadow: '#144a27',
    boots: '#8a9a5b',
    bootsHighlight: '#b7c986',
    accent: '#a3e635',
    accentDark: '#3f6212',
  },
  overlay: [
    '.....RRRRRR.......',
    '....RRQQQQRR......',
    '...RRQQQQQQRR.....',
    '...RRRRRRRRRR.....',
    '..RRR......RRR....',
    '..RR........RR....',
    '..RR........RR....',
    '..RR........RR....',
    '..RR........RR....',
    '..RR........RR....',
    '..RR........RR....',
    '..RR........RR....',
    '...R........R.....',
    '...R........R.....',
    '..E..........E....',
    '..E..........E....',
  ],
};

const MERCHANT_SPEC: NpcProfileSpec = {
  kind: 'merchant',
  label: '商人',
  headwear: '棕色探险圆帽',
  accessory: '浓密白胡须、褐色大衣与金扣',
  colors: {
    skin: '#e0b184',
    skinHighlight: '#f2cda3',
    skinShadow: '#bd8659',
    hair: '#6b4f2a',
    hairHighlight: '#9a7543',
    hairShadow: '#3d2a14',
    shirt: '#7c4a24',
    shirtHighlight: '#a86b34',
    shirtShadow: '#4a2c14',
    pants: '#4a3a2a',
    pantsHighlight: '#6e563e',
    pantsShadow: '#2f2419',
    boots: '#3b2413',
    bootsHighlight: '#69411f',
    accent: '#a16207',
    accentDark: '#78350f',
  },
  overlay: [
    '....AAAAAAAA......',
    '...AAAAAAAAAA.....',
    '...AAAAAAAAAA.....',
    '..AAAAAAAAAAAA....',
    '.AAAAAAAAAAAAAA...',
    '..................',
    '..................',
    '..................',
    '....ZZZZZZZZ......',
    '....ZZZZZZZZ......',
    '.....ZZZZZZ.......',
    '......ZZZZ........',
    '.......ZZ.........',
    '..................',
    '........Y.........',
    '........Y.........',
  ],
};

const DEMOLITIONIST_SPEC: NpcProfileSpec = {
  kind: 'demolitionist',
  label: '爆破专家',
  headwear: '亮黄矿工安全帽与头灯',
  accessory: '橘红大胡子、棕色围裙工装',
  colors: {
    skin: '#d99a6c',
    skinHighlight: '#f1b98f',
    skinShadow: '#b16e44',
    hair: '#c2410c',
    hairHighlight: '#fb923c',
    hairShadow: '#7c2d12',
    shirt: '#8a5a2b',
    shirtHighlight: '#b47a42',
    shirtShadow: '#5c3a18',
    pants: '#44515e',
    pantsHighlight: '#64748b',
    pantsShadow: '#2f3944',
    boots: '#292524',
    bootsHighlight: '#57534e',
    accent: '#f59e0b',
    accentDark: '#b45309',
  },
  overlay: [
    '.....AAAAAA.......',
    '....AAZZZZAA......',
    '....AAAAAAAA......',
    '...AAAAAAAAAA.....',
    '..................',
    '..................',
    '..................',
    '..................',
    '...AAAAAAAAAA.....',
    '...AAAAAAAAAA.....',
    '....AAAAAAAA......',
    '.....AAAAAA.......',
    '......AAAA........',
    '..................',
    '....CCCCCCCC......',
    '....CCCCCCCC......',
  ],
};

const ARMS_DEALER_SPEC: NpcProfileSpec = {
  kind: 'arms_dealer',
  label: '军火商',
  headwear: '深黑刺头',
  accessory: '冷灰长风衣、酒红内搭、黑靴',
  colors: {
    skin: '#c98f63',
    skinHighlight: '#e8b184',
    skinShadow: '#9f673f',
    hair: '#111827',
    hairHighlight: '#374151',
    hairShadow: '#030712',
    shirt: '#1f2937',
    shirtHighlight: '#475569',
    shirtShadow: '#0f172a',
    pants: '#1e293b',
    pantsHighlight: '#334155',
    pantsShadow: '#0f172a',
    boots: '#0b1120',
    bootsHighlight: '#334155',
    accent: '#b91c1c',
    accentDark: '#450a0a',
  },
  overlay: [
    '.....RR..RR.......',
    '....RRRR.RRRR.....',
    '...RRRTRRRTRRR....',
    '...RRRRRRRRRRR....',
    '....RRRRRRRR......',
    '..................',
    '..................',
    '..................',
    '..................',
    '............X.....',
    '..................',
    '..................',
    '........A.........',
    '........A.........',
    '.......AAA........',
  ],
};

const OLD_MAN_SPEC: NpcProfileSpec = {
  kind: 'old_man',
  label: '老人',
  headwear: '白发白长须',
  accessory: '深蓝灰地牢长袍',
  colors: {
    skin: '#cfae8a',
    skinHighlight: '#e6c9a6',
    skinShadow: '#a98662',
    hair: '#e2e8f0',
    hairHighlight: '#ffffff',
    hairShadow: '#94a3b8',
    shirt: '#334155',
    shirtHighlight: '#475569',
    shirtShadow: '#1e293b',
    pants: '#293548',
    pantsHighlight: '#3d4d63',
    pantsShadow: '#172033',
    boots: '#1e293b',
    bootsHighlight: '#475569',
    accent: '#7c8aa0',
    accentDark: '#334155',
  },
  overlay: [
    '.....ZZZZZZ.......',
    '....ZZZZZZZZ......',
    '...ZZZZZZZZZZ.....',
    '...ZZZZZZZZZZ.....',
    '...ZZ........ZZ...',
    '...ZZ........ZZ...',
    '..................',
    '..................',
    '....ZZZZZZZZ......',
    '....ZZZZZZZZ......',
    '....ZZZZZZZZ......',
    '.....ZZZZZZ.......',
    '.....ZZZZZZ.......',
    '......ZZZZ........',
    '......ZZZ.........',
    '..................',
  ],
};

const GOBLIN_SPEC: NpcProfileSpec = {
  kind: 'goblin_tinkerer',
  label: '哥布林工匠',
  headwear: '尖耳与黄铜护目镜',
  accessory: '深褐工匠背心、工具腰带',
  colors: {
    skin: '#7fb54a',
    skinHighlight: '#a8d16d',
    skinShadow: '#57852f',
    hair: '#3f3f1f',
    hairHighlight: '#6b6b32',
    hairShadow: '#242410',
    shirt: '#6b3f1d',
    shirtHighlight: '#99622e',
    shirtShadow: '#452612',
    pants: '#4b5563',
    pantsHighlight: '#6b7280',
    pantsShadow: '#374151',
    boots: '#292524',
    bootsHighlight: '#57534e',
    accent: '#b45309',
    accentDark: '#78350f',
  },
  overlay: [
    '..................',
    '.....RRRRRR.......',
    '....RRRRRRRR......',
    '...MMGGMMGGMM.....',
    '....MMMMMMMM......',
    '..SS..........SS..',
    '..SS..........SS..',
    '..S............S..',
    '..................',
    '..................',
    '..................',
    '........YY........',
    '.......YYYY.......',
    '..................',
    '....CCCCCCCC......',
    '....CCCCCCCC......',
  ],
};

const WIZARD_SPEC: NpcProfileSpec = {
  kind: 'wizard',
  label: '巫师',
  headwear: '深蓝金星尖顶巫师帽',
  accessory: '长白须、星空蓝紫长袍',
  colors: {
    skin: '#e0b184',
    skinHighlight: '#f2cda3',
    skinShadow: '#b98458',
    hair: '#f1f5f9',
    hairHighlight: '#ffffff',
    hairShadow: '#cbd5e1',
    shirt: '#4c1d95',
    shirtHighlight: '#6d28d9',
    shirtShadow: '#2e1065',
    pants: '#3b1478',
    pantsHighlight: '#5b21b6',
    pantsShadow: '#240a52',
    boots: '#1e1b4b',
    bootsHighlight: '#4338ca',
    accent: '#a855f7',
    accentDark: '#581c87',
  },
  overlay: [
    '.........AA.......',
    '........AAA.......',
    '.......AAYA.......',
    '......AAAAA.......',
    '.....AAAAAAA......',
    '..AAAAAAAAAAAAA...',
    '..................',
    '..................',
    '....ZZZZZZZZ......',
    '....ZZZZZZZZ......',
    '.....ZZZZZZ.......',
    '......ZZZZ........',
    '......ZZZZ........',
    '.......ZZ.........',
    '.......ZZ.........',
    '..................',
  ],
};

const MECHANIC_SPEC: NpcProfileSpec = {
  kind: 'mechanic',
  label: '机械师',
  headwear: '亮红单马尾与额头护目镜',
  accessory: '蓝色机械工装、工具腰带',
  colors: {
    skin: '#f1c29b',
    skinHighlight: '#ffddb7',
    skinShadow: '#c89165',
    hair: '#dc2626',
    hairHighlight: '#f87171',
    hairShadow: '#991b1b',
    shirt: '#0284c7',
    shirtHighlight: '#38bdf8',
    shirtShadow: '#075985',
    pants: '#1e3a5f',
    pantsHighlight: '#355a83',
    pantsShadow: '#14263f',
    boots: '#334155',
    bootsHighlight: '#64748b',
    accent: '#78350f',
    accentDark: '#451a03',
  },
  overlay: [
    '.....RRRRRR.......',
    '....RRQQQQRR......',
    '....RRQQQQRR......',
    '...MMGGMMGGMM.....',
    '....MMMMMMMM......',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..QQ..........QQ..',
    '..................',
    '..................',
    '.......AAAA.......',
    '......AAAAAA......',
    '..................',
  ],
};

const ANGLER_SPEC: NpcProfileSpec = {
  kind: 'angler',
  label: '渔夫',
  headwear: '宽檐草帽与蓝丝带',
  accessory: '海蓝背心、短裤、木钓竿',
  colors: {
    skin: '#e8bb8b',
    skinHighlight: '#f6cfa9',
    skinShadow: '#c98f63',
    hair: '#7c4a24',
    hairHighlight: '#b57a35',
    hairShadow: '#4a2a10',
    shirt: '#f8fafc',
    shirtHighlight: '#ffffff',
    shirtShadow: '#cbd5e1',
    pants: '#1d4ed8',
    pantsHighlight: '#3b82f6',
    pantsShadow: '#1e3a8a',
    boots: '#92400e',
    bootsHighlight: '#b45309',
    accent: '#2563eb',
    accentDark: '#1e40af',
  },
  overlay: [
    '....YYYYYYYY......',
    '...YYYYYYYYYY.....',
    '..YYYYYYYYYYYY....',
    '.YYYYYYYYYYYYYY...',
    '..YYYYYYYYYYYY....',
    '...YYYYYYYYYY.....',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '........A.........',
    '.......AAA........',
    '..................',
    '....AAAA..AAAA....',
    '..................',
  ],
};

const WITCH_DOCTOR_SPEC: NpcProfileSpec = {
  kind: 'witch_doctor',
  label: '巫医',
  headwear: '部落羽毛面具头饰',
  accessory: '蜥蜴绿肤、翡翠颈饰',
  colors: {
    skin: '#57a65a',
    skinHighlight: '#82cc7c',
    skinShadow: '#357c3b',
    hair: '#1f4d2a',
    hairHighlight: '#3f7a43',
    hairShadow: '#102f1a',
    shirt: '#166534',
    shirtHighlight: '#22c55e',
    shirtShadow: '#0b3d20',
    pants: '#14532d',
    pantsHighlight: '#2f7d4d',
    pantsShadow: '#08351b',
    boots: '#3f2a1d',
    bootsHighlight: '#6b4a32',
    accent: '#dc2626',
    accentDark: '#7f1d1d',
  },
  overlay: [
    '..F...X...F.......',
    '..FF..XXX..FF.....',
    '...FF.XXX.FF......',
    '....FFFFFFF.......',
    '...ZZZZZZZZZZ.....',
    '....ZZZZZZZZ......',
    '..................',
    '..................',
    '..................',
    '..................',
    '.......EEEE.......',
    '......EE..EE......',
    '.......YYYY.......',
    '..................',
    '..................',
    '..................',
  ],
};

const STEAMPUNKER_SPEC: NpcProfileSpec = {
  kind: 'steampunker',
  label: '蒸汽朋克人',
  headwear: '黄铜护目镜高帽',
  accessory: '褐紫维多利亚风衣、黄铜齿轮',
  colors: {
    skin: '#f1c29b',
    skinHighlight: '#ffddb7',
    skinShadow: '#c89165',
    hair: '#5b3a1e',
    hairHighlight: '#8a5c2e',
    hairShadow: '#321d0c',
    shirt: '#701a3f',
    shirtHighlight: '#a12c5c',
    shirtShadow: '#4a0f2a',
    pants: '#3f1d2e',
    pantsHighlight: '#5f3046',
    pantsShadow: '#28111f',
    boots: '#1c1917',
    bootsHighlight: '#57534e',
    accent: '#b45309',
    accentDark: '#78350f',
  },
  overlay: [
    '.....AAAAAA.......',
    '.....AAMMAA.......',
    '.....AAGAAA.......',
    '....AAAAAAAA......',
    '...AAAAAAAAAA.....',
    '..AAAAAAAAAAAA....',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '.......YYY........',
    '......YMMMY.......',
    '.......YYY........',
    '..................',
    '..................',
  ],
};

const DYE_TRADER_SPEC: NpcProfileSpec = {
  kind: 'dye_trader',
  label: '染料商',
  headwear: '紫红异域头巾与宝石',
  accessory: '金色镶边长袍、彩虹腰带',
  colors: {
    skin: '#c68642',
    skinHighlight: '#e5a963',
    skinShadow: '#9a5f28',
    hair: '#2b1b12',
    hairHighlight: '#4a2e1d',
    hairShadow: '#160d08',
    shirt: '#4c1d95',
    shirtHighlight: '#7c3aed',
    shirtShadow: '#2e1065',
    pants: '#3b0764',
    pantsHighlight: '#6b21a8',
    pantsShadow: '#26053f',
    boots: '#292524',
    bootsHighlight: '#57534e',
    accent: '#a21caf',
    accentDark: '#701a75',
  },
  overlay: [
    '.....AAAAAA.......',
    '....AAAAAAAA......',
    '...AAAYYYYAAA.....',
    '...AAAAAAAAAA.....',
    '..AAAAAAAAAAAA....',
    '...AAAAAAAAAA.....',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '.......YYY........',
    '.......YXY........',
    '....YYYYYYYYYY....',
    '....Y........Y....',
  ],
};

const CLOTHIER_SPEC: NpcProfileSpec = {
  kind: 'clothier',
  label: '服装商',
  headwear: '猩红礼帽',
  accessory: '深红裁缝礼服与白领结',
  colors: {
    skin: '#e8bb8b',
    skinHighlight: '#f6cfa9',
    skinShadow: '#c98f63',
    hair: '#f8fafc',
    hairHighlight: '#ffffff',
    hairShadow: '#cbd5e1',
    shirt: '#991b1b',
    shirtHighlight: '#dc2626',
    shirtShadow: '#5f1010',
    pants: '#1f2937',
    pantsHighlight: '#374151',
    pantsShadow: '#111827',
    boots: '#0f172a',
    bootsHighlight: '#334155',
    accent: '#7f1d1d',
    accentDark: '#450a0a',
  },
  overlay: [
    '......AAAA........',
    '......AAAA........',
    '......AAAA........',
    '.....AAAAAA.......',
    '...AAAAAAAAAA.....',
    '..AAAAAAAAAAAA....',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '.......ZZZ........',
    '......ZZZZZ.......',
    '.......ZZZ........',
    '..................',
    '..................',
  ],
};

const TAVERNKEEP_SPEC: NpcProfileSpec = {
  kind: 'tavernkeep',
  label: '酒馆老板',
  headwear: '光头高光与浓棕胡须',
  accessory: '白衬衫、皮革围裙、麦酒杯',
  colors: {
    skin: '#e0b184',
    skinHighlight: '#ffd2a3',
    skinShadow: '#b67c50',
    hair: '#8a4b1f',
    hairHighlight: '#b96a2c',
    hairShadow: '#542c10',
    shirt: '#f8fafc',
    shirtHighlight: '#ffffff',
    shirtShadow: '#cbd5e1',
    pants: '#44403c',
    pantsHighlight: '#6b625b',
    pantsShadow: '#292524',
    boots: '#1c1917',
    bootsHighlight: '#57534e',
    accent: '#57341a',
    accentDark: '#3a2110',
  },
  overlay: [
    '.....HHHHHH.......',
    '....HHHHHHHH......',
    '...SHHHHHHHHS.....',
    '...SSSSSSSSSS.....',
    '...SSSSSSSSSS.....',
    '...SSSSSSSSSS.....',
    '..................',
    '..................',
    '....RRRRRRRR......',
    '....RRRRRRRR......',
    '.....RRRRRR.......',
    '......RRRR........',
    '.......RR.........',
    '..................',
    '....CCCCCCCC......',
    '....CCCCCCCC......',
  ],
};

const NPC_SPECS: Readonly<Record<NpcKind, NpcProfileSpec>> = {
  guide: GUIDE_SPEC,
  merchant: MERCHANT_SPEC,
  old_man: OLD_MAN_SPEC,
  nurse: NURSE_SPEC,
  demolitionist: DEMOLITIONIST_SPEC,
  dryad: DRYAD_SPEC,
  arms_dealer: ARMS_DEALER_SPEC,
  goblin_tinkerer: GOBLIN_SPEC,
  wizard: WIZARD_SPEC,
  mechanic: MECHANIC_SPEC,
  angler: ANGLER_SPEC,
  witch_doctor: WITCH_DOCTOR_SPEC,
  steampunker: STEAMPUNKER_SPEC,
  dye_trader: DYE_TRADER_SPEC,
  clothier: CLOTHIER_SPEC,
  tavernkeep: TAVERNKEEP_SPEC,
};

const npcProfiles = {} as Record<NpcKind, HumanoidPixelProfile>;
for (const kind of npcKindList) {
  const spec = NPC_SPECS[kind];
  npcProfiles[kind] = makeProfile(
    spec.kind,
    spec.label,
    spec.headwear,
    spec.accessory,
    spec.colors,
    spec.overlay,
  );
}

/** Complete, compile-time-checked roster of all sixteen Town NPC appearances. */
export const NPC_PIXEL_PROFILES: Readonly<Record<NpcKind, HumanoidPixelProfile>> =
  npcProfiles;

/* -------------------------------------------------------------------------- */
/* Player appearances                                                         */
/* -------------------------------------------------------------------------- */

const PLAYER_DEFAULT_COLORS: HumanoidPaletteColors = {
  skin: '#e8bb8b',
  skinHighlight: '#f6cfa9',
  skinShadow: '#c98f63',
  hair: '#5b371f',
  hairHighlight: '#8a5a2b',
  hairShadow: '#2f1b0e',
  shirt: '#2f7f8c',
  shirtHighlight: '#4bb3bf',
  shirtShadow: '#205a63',
  pants: '#33415c',
  pantsHighlight: '#4b5f82',
  pantsShadow: '#25324a',
  boots: '#3b2413',
  bootsHighlight: '#69411f',
  accent: '#8a5a2b',
  accentDark: '#4a2f1d',
};

const PLAYER_SPECS: Readonly<Record<string, PlayerProfileSpec>> = {
  default: {
    id: 'default',
    label: '经典冒险家',
    headwear: '经典棕色刺发',
    accessory: '青绿衬衫与皮靴',
    colors: PLAYER_DEFAULT_COLORS,
    overlay: [
      '.....R...RR.......',
      '....RRR.RRRR......',
      '...RRQRRRRQRR.....',
      '...RQQQQQQQQR.....',
      '...RRRRRRRRRR.....',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '........Y.........',
      '........Y.........',
      '........Y.........',
    ],
  },
  copper_armor: {
    id: 'copper_armor',
    label: '铜制护甲',
    headwear: '铜制圆盔与护颊',
    accessory: '暖铜胸甲、护肩与护胫',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      shirt: '#a9572b',
      shirtHighlight: '#d47c3e',
      shirtShadow: '#7f3f1f',
      pants: '#7c4a24',
      pantsHighlight: '#a86b34',
      pantsShadow: '#4a2c14',
      accent: '#d47c3e',
      accentDark: '#7f3f1f',
    },
    overlay: [
      '.....AAAAAA.......',
      '....AALLLAAA......',
      '...AAAAAYAAAA.....',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '....AALLLLAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  iron_armor: {
    id: 'iron_armor',
    label: '铁制护甲',
    headwear: '铁制全罩盔',
    accessory: '冷钢胸甲与厚重护肩',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      shirt: '#8e9caf',
      shirtHighlight: '#d6e2f0',
      shirtShadow: '#64748b',
      pants: '#64748b',
      pantsHighlight: '#94a3b8',
      pantsShadow: '#475569',
      accent: '#cbd5e1',
      accentDark: '#475569',
    },
    overlay: [
      '.....AAAAAA.......',
      '....AALLLAAA......',
      '...AAAYYYAAAA.....',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AALLLLLLAA.....',
      '....AALLLLAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  gold_armor: {
    id: 'gold_armor',
    label: '金制护甲',
    headwear: '黄金王冠盔',
    accessory: '耀金胸甲与红宝石扣',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      shirt: '#b45309',
      shirtHighlight: '#facc15',
      shirtShadow: '#78350f',
      pants: '#92400e',
      pantsHighlight: '#d97706',
      pantsShadow: '#5c2a06',
      accent: '#facc15',
      accentDark: '#a16207',
    },
    overlay: [
      '.....AAAAAA.......',
      '....AAYAAYAA......',
      '...AAAYYYYAAA.....',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAYLLLLYAA.....',
      '....AAYLLYAA......',
      '........X.........',
      '.......XXX........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  demonite_armor: {
    id: 'demonite_armor',
    label: '暗影护甲',
    headwear: '暗影尖角盔',
    accessory: '紫黑魔矿胸甲与发光纹路',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#2e1065',
      hairHighlight: '#6d28d9',
      hairShadow: '#14052e',
      shirt: '#4c1d95',
      shirtHighlight: '#a855f7',
      shirtShadow: '#2e1065',
      pants: '#3b0764',
      pantsHighlight: '#7e22ce',
      pantsShadow: '#24053f',
      boots: '#1e1b4b',
      bootsHighlight: '#4c1d95',
      accent: '#7e22ce',
      accentDark: '#3b0764',
    },
    overlay: [
      '..AA.....AA.......',
      '..AAA...AAA.......',
      '...AAAAAAAAAA.....',
      '...AALLLLLLAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AALLLLLLAA.....',
      '....AALLLLAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  crimson_armor: {
    id: 'crimson_armor',
    label: '猩红护甲',
    headwear: '猩红血纹面具盔',
    accessory: '暗红胸甲与血红纹章',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#450a0a',
      hairHighlight: '#7f1d1d',
      hairShadow: '#1f0404',
      shirt: '#991b1b',
      shirtHighlight: '#ef4444',
      shirtShadow: '#5f1010',
      pants: '#7f1d1d',
      pantsHighlight: '#b91c1c',
      pantsShadow: '#450a0a',
      accent: '#dc2626',
      accentDark: '#7f1d1d',
    },
    overlay: [
      '.....AAAAAA.......',
      '....AAXXAAAA......',
      '...AAXAAXAAAA.....',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAXXAAXXAA.....',
      '....AAXXXXAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  molten_armor: {
    id: 'molten_armor',
    label: '狱炎护甲',
    headwear: '熔火双角盔',
    accessory: '狱炎胸甲与岩浆纹路',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#7c2d12',
      hairHighlight: '#f97316',
      hairShadow: '#431407',
      shirt: '#9a3412',
      shirtHighlight: '#fb923c',
      shirtShadow: '#7c2d12',
      pants: '#7c2d12',
      pantsHighlight: '#ea580c',
      pantsShadow: '#431407',
      accent: '#f97316',
      accentDark: '#7c2d12',
    },
    overlay: [
      '..AA.....AA.......',
      '..AAA...AAA.......',
      '...AAAAAAAAAA.....',
      '...AAYYAAYYAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAYYAAYYAA.....',
      '....AAYYYYAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  necro_armor: {
    id: 'necro_armor',
    label: '死灵护甲',
    headwear: '骨制兜帽与骷髅面甲',
    accessory: '骨白胸甲与暗紫披巾',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#e2e8f0',
      hairHighlight: '#ffffff',
      hairShadow: '#94a3b8',
      shirt: '#475569',
      shirtHighlight: '#cbd5e1',
      shirtShadow: '#1e293b',
      pants: '#334155',
      pantsHighlight: '#64748b',
      pantsShadow: '#1e293b',
      accent: '#e2e8f0',
      accentDark: '#475569',
    },
    overlay: [
      '.....AAAAAA.......',
      '....AALLLLAA......',
      '...AAAKAAKAAAA....',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAYYYYYYAA.....',
      '....AAYYYYAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  jungle_armor: {
    id: 'jungle_armor',
    label: '丛林护甲',
    headwear: '丛林藤蔓羽冠',
    accessory: '翠绿胸甲与叶片护肩',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#14532d',
      hairHighlight: '#22c55e',
      hairShadow: '#052e16',
      shirt: '#15803d',
      shirtHighlight: '#4ade80',
      shirtShadow: '#14532d',
      pants: '#166534',
      pantsHighlight: '#22c55e',
      pantsShadow: '#052e16',
      accent: '#a3e635',
      accentDark: '#3f6212',
    },
    overlay: [
      '.....AA.AA........',
      '....AAAAAA........',
      '...AAEAAAEAA......',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAEAAAAEAA.....',
      '....AAEEEEAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  spider_armor: {
    id: 'spider_armor',
    label: '蜘蛛护甲',
    headwear: '蛛纹兜帽',
    accessory: '黑紫蛛丝胸甲与四眼纹章',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#1e1b4b',
      hairHighlight: '#4338ca',
      hairShadow: '#0f0b2e',
      shirt: '#312e81',
      shirtHighlight: '#6366f1',
      shirtShadow: '#1e1b4b',
      pants: '#1f1d47',
      pantsHighlight: '#4338ca',
      pantsShadow: '#0f0b2e',
      accent: '#4f46e5',
      accentDark: '#1e1b4b',
    },
    overlay: [
      '.....AAAAAA.......',
      '....AALLLLAA......',
      '...AAAKAAKAAAA....',
      '...AAAAAAAAAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAKAKAKAA......',
      '....AAAKKAA.......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  hallowed_armor: {
    id: 'hallowed_armor',
    label: '神圣护甲',
    headwear: '神圣骑士盔与金色羽饰',
    accessory: '白金胸甲、圣光护肩与蓝披风',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#fef3c7',
      hairHighlight: '#ffffff',
      hairShadow: '#facc15',
      shirt: '#f8fafc',
      shirtHighlight: '#ffffff',
      shirtShadow: '#94a3b8',
      pants: '#cbd5e1',
      pantsHighlight: '#f8fafc',
      pantsShadow: '#64748b',
      boots: '#ca8a04',
      bootsHighlight: '#fde047',
      accent: '#facc15',
      accentDark: '#a16207',
    },
    overlay: [
      '.......Y..........',
      '....YYYYYYY.......',
      '...AALLLLLLAA.....',
      '...AAYLLLLYAA.....',
      '...AAAAAAAAAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...AAAAAAAAAA.....',
      '...AAYLLLLYAA.....',
      '....AAYYYYAA......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '.....AAAAAA.......',
      '.....AAAAAA.......',
    ],
  },
  pharaoh_robe: {
    id: 'pharaoh_robe',
    label: '法老长袍',
    headwear: '金蓝法老头巾与眼镜蛇饰',
    accessory: '尼罗河金蓝长袍与金项圈',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      skin: '#c68642',
      skinHighlight: '#e5a963',
      skinShadow: '#9a5f28',
      shirt: '#1d4ed8',
      shirtHighlight: '#3b82f6',
      shirtShadow: '#1e3a8a',
      pants: '#1e40af',
      pantsHighlight: '#2563eb',
      pantsShadow: '#172554',
      boots: '#ca8a04',
      bootsHighlight: '#fde047',
      accent: '#facc15',
      accentDark: '#a16207',
    },
    overlay: [
      '.....AAAAAA.......',
      '....AAYYYYAA......',
      '...AAAYYAYAAA.....',
      '...AAAAAAAAAA.....',
      '...AAYAAAAYAA.....',
      '...AA......AA.....',
      '..................',
      '..................',
      '...YYYYYYYYYY.....',
      '...YAAYYYYAAY.....',
      '....YAAAAAAY......',
      '........Y.........',
      '.......YYY........',
      '..................',
      '....YYYYYYYYYY....',
      '....Y........Y....',
    ],
  },
  familiar_wig: {
    id: 'familiar_wig',
    label: '熟悉假发',
    headwear: '蓬松棕色冒险家假发',
    accessory: '浅蓝轻皮外套与金色腰扣',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#3f2414',
      hairHighlight: '#a86b34',
      hairShadow: '#241208',
      shirt: '#38bdf8',
      shirtHighlight: '#bae6fd',
      shirtShadow: '#0ea5e9',
      accent: '#fbbf24',
      accentDark: '#92400e',
    },
    overlay: [
      '....RRRRRRRR......',
      '...RRQQQQQQRR.....',
      '...RRQQQQQQRR.....',
      '...RRRRRRRRRR.....',
      '..RR........RR....',
      '..RR........RR....',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '........Y.........',
      '.......YYY........',
      '..................',
      '....YYYYYYYYYY....',
      '....Y........Y....',
    ],
  },
  hero_outfit: {
    id: 'hero_outfit',
    label: '英雄套装',
    headwear: '经典绿色尖顶帽',
    accessory: '翠绿勇者束腰短袍与金扣',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#3f2414',
      hairHighlight: '#8a5a2b',
      hairShadow: '#241208',
      shirt: '#059669',
      shirtHighlight: '#34d399',
      shirtShadow: '#065f46',
      pants: '#3b2114',
      pantsHighlight: '#78350f',
      pantsShadow: '#241208',
      boots: '#3b2114',
      bootsHighlight: '#fbbf24',
      accent: '#10b981',
      accentDark: '#022c22',
    },
    overlay: [
      '......AAAA........',
      '.....AAAAAA.......',
      '....AAAAAAAA......',
      '...AAAAAAAAAA.....',
      '..AAAAAAAAAAAA....',
      '.AAAAAAAAAAAAAA...',
      '..................',
      '..................',
      '..................',
      '..................',
      '.......YYY........',
      '......YYYYY.......',
      '..................',
      '..................',
      '....YYYYYYYYYY....',
      '....Y........Y....',
    ],
  },
  archaeologist_suit: {
    id: 'archaeologist_suit',
    label: '考古学家套装',
    headwear: '棕色宽檐探险帽',
    accessory: '焦糖色风衣、斜挎皮革弹药带',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      shirt: '#b45309',
      shirtHighlight: '#d97706',
      shirtShadow: '#92400e',
      pants: '#78350f',
      pantsHighlight: '#a16207',
      pantsShadow: '#451a03',
      accent: '#a16207',
      accentDark: '#451a03',
    },
    overlay: [
      '....AAAAAA........',
      '...AAAAAAAAA......',
      '...AAAAAAAAA......',
      '..AAAAAAAAAAA.....',
      '.AAAAAAAAAAAAA....',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '........Y.........',
      '......AAAAAA......',
      '.....AAAAAA.......',
      '..................',
      '..................',
    ],
  },
  princess_dress: {
    id: 'princess_dress',
    label: '公主裙',
    headwear: '金粉公主冠冕',
    accessory: '粉色层叠长裙与金色裙摆',
    colors: {
      ...PLAYER_DEFAULT_COLORS,
      hair: '#7c4a24',
      hairHighlight: '#c98f63',
      hairShadow: '#4a2a10',
      shirt: '#ec4899',
      shirtHighlight: '#f9a8d4',
      shirtShadow: '#be185d',
      pants: '#db2777',
      pantsHighlight: '#f472b6',
      pantsShadow: '#9d174d',
      boots: '#fbbf24',
      bootsHighlight: '#fde047',
      accent: '#f472b6',
      accentDark: '#be185d',
    },
    overlay: [
      '.......Y..........',
      '......YYY.........',
      '.....YYYYY........',
      '...YYYYYYYYYY.....',
      '...YYYYYYYYYY.....',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '........Y.........',
      '.......YYY........',
      '..................',
      '....YYYYYYYYYY....',
      '....Y........Y....',
    ],
  },
};

const playerProfiles: Record<string, HumanoidPixelProfile> = {};
for (const key of Object.keys(PLAYER_SPECS)) {
  const spec = PLAYER_SPECS[key];
  if (!spec) {
    continue;
  }
  playerProfiles[key] = makeProfile(
    spec.id,
    spec.label,
    spec.headwear,
    spec.accessory,
    spec.colors,
    spec.overlay,
  );
}
// Classic "Shadow" armour is represented by the Demonite look in this build.
const demoniteProfile = playerProfiles.demonite_armor;
if (demoniteProfile) {
  playerProfiles.shadow_armor = demoniteProfile;
}

/** Player armour / vanity looks, keyed by the equipped `ItemId`. */
export const PLAYER_PIXEL_PROFILES: Readonly<Record<string, HumanoidPixelProfile>> =
  playerProfiles;

/**
 * Vanity wins over functional armour, exactly like the game's transmog rules.
 * Unknown future armour ids gracefully use the classic adventurer skin.
 */
export function resolvePlayerPixelProfile(
  player: PlayerState,
): HumanoidPixelProfile {
  const vanity = player.equippedVanityArmor ?? null;
  const armor = player.equippedArmor ?? null;
  const key = vanity ?? armor ?? 'default';
  return PLAYER_PIXEL_PROFILES[key] ?? PLAYER_PIXEL_PROFILES.default!;
}

/* -------------------------------------------------------------------------- */
/* Drawing                                                                    */
/* -------------------------------------------------------------------------- */

export interface NpcPixelRenderState {
  readonly moving?: boolean;
  readonly onGround?: boolean;
  readonly facing?: 1 | -1;
  readonly hitFlash?: boolean;
}

function drawHumanoidGrid(
  ctx: CanvasRenderingContext2D,
  grid: PixelSpriteGrid,
  palette: PixelPalette,
  cacheKey: string,
  x: number,
  y: number,
  width: number,
  height: number,
  facing: 1 | -1,
  hitFlash: boolean,
): void {
  const scale = Math.max(1, Math.round(height / HUMANOID_SPRITE_HEIGHT));
  const drawWidth = HUMANOID_SPRITE_WIDTH * scale;
  const drawHeight = HUMANOID_SPRITE_HEIGHT * scale;
  const destX = Math.round(x + width / 2 - drawWidth / 2);
  const destY = Math.round(y + height - drawHeight);

  ctx.imageSmoothingEnabled = false;
  const sprite = getCachedPixelSprite(cacheKey, grid, palette);
  if (sprite) {
    drawPixelSprite(ctx, sprite, destX, destY, scale, facing === -1, hitFlash);
    return;
  }
  const buffer = rasterizePixelGrid(grid, palette);
  drawRasterizedPixelBuffer(
    ctx,
    buffer,
    destX,
    destY,
    scale,
    facing === -1,
    hitFlash,
  );
}

function resolveNpcFrame(
  profile: HumanoidPixelProfile,
  moving: boolean,
  onGround: boolean,
  nowMs: number,
  seed: number,
): PixelSpriteGrid {
  if (!onGround) {
    return profile.jumpFrame;
  }
  if (!moving) {
    return profile.walkFrames[0] ?? profile.jumpFrame;
  }
  const frame = Math.floor((nowMs + seed * 97) / 125) % HUMANOID_WALK_FRAME_COUNT;
  return profile.walkFrames[(frame + HUMANOID_WALK_FRAME_COUNT) % HUMANOID_WALK_FRAME_COUNT] ??
    profile.walkFrames[0] ??
    profile.jumpFrame;
}

/**
 * Draws one of the sixteen town NPCs with its dedicated pixel profile. Returns
 * true for every known `NpcKind`; `false` is reserved for future unknown kinds.
 */
export function drawTerrariaPixelNpc(
  ctx: CanvasRenderingContext2D,
  npc: NpcEntity,
  x: number,
  y: number,
  width: number,
  height: number,
  nowMs: number,
  state?: NpcPixelRenderState,
): boolean {
  const profile = NPC_PIXEL_PROFILES[npc.kind];
  if (!profile) {
    return false;
  }
  const moving = state?.moving ?? (npc.onGround && Math.abs(npc.vx) > 4);
  const onGround = state?.onGround ?? npc.onGround;
  const facing = state?.facing ?? npc.facing;
  const grid = resolveNpcFrame(
    profile,
    moving,
    onGround,
    Number.isFinite(nowMs) ? nowMs : 0,
    npc.id,
  );
  const frameIndex = grid === profile.jumpFrame
    ? 'jump'
    : `walk${profile.walkFrames.indexOf(grid)}`;
  drawHumanoidGrid(
    ctx,
    grid,
    profile.palette,
    `npc:${npc.kind}:${frameIndex}`,
    x,
    y,
    width,
    height,
    facing,
    state?.hitFlash === true,
  );
  return true;
}

export type TerrariaPlayerRenderState = GameState | PlayerState;

function extractPlayer(state: TerrariaPlayerRenderState): PlayerState {
  return 'player' in state ? state.player : state;
}

function resolvePlayerFrame(profile: HumanoidPixelProfile, player: PlayerState, nowMs: number): { grid: PixelSpriteGrid; key: string } {
  if (!player.onGround) {
    return { grid: profile.jumpFrame, key: 'jump' };
  }
  const moving = Math.abs(player.vx) > 12;
  if (!moving) {
    return { grid: profile.walkFrames[0] ?? profile.jumpFrame, key: 'walk0' };
  }
  const frame = Math.floor((nowMs + player.animTimer * 125) / 110) % HUMANOID_WALK_FRAME_COUNT;
  const normalized = (frame + HUMANOID_WALK_FRAME_COUNT) % HUMANOID_WALK_FRAME_COUNT;
  return {
    grid: profile.walkFrames[normalized] ?? profile.walkFrames[0] ?? profile.jumpFrame,
    key: `walk${normalized}`,
  };
}

/**
 * Draws the player body using the shared 18×26 Terraria frame. Equipment and
 * vanity are resolved from `equippedVanityArmor` first, then `equippedArmor`.
 * Renderer.ts keeps the held weapon, wings, minecart, dash afterimages and
 * lighting passes in their original pipeline around this body call.
 */
export function drawTerrariaPixelPlayer(
  ctx: CanvasRenderingContext2D,
  state: TerrariaPlayerRenderState,
  x: number,
  y: number,
  width: number,
  height: number,
  nowMs: number,
): boolean {
  const player = extractPlayer(state);
  if (player.dead) {
    return false;
  }
  const profile = resolvePlayerPixelProfile(player);
  const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
  const { grid, key } = resolvePlayerFrame(profile, player, safeNow);
  // v2.32.0: apply custom Character Creator appearance colors when wearing default outfit
  const app = player.appearance;
  const hasArmor =
    player.equippedVanityArmor != null || player.equippedArmor != null;
  const effectivePalette =
    app && !hasArmor
      ? {
          ...profile.palette,
          H: app.hairColor,
          R: app.hairColor,
          D: app.hairColor,
          S: app.skinColor,
          T: app.shirtColor,
          P: app.pantsColor,
          B: app.shoeColor,
        }
      : profile.palette;
  const cacheSuffix =
    app && !hasArmor
      ? `:${app.hairColor}:${app.skinColor}:${app.shirtColor}:${app.pantsColor}`
      : '';
  drawHumanoidGrid(
    ctx,
    grid,
    effectivePalette,
    `player:${profile.id}:${key}${cacheSuffix}`,
    x,
    y,
    width,
    height,
    player.facing,
    player.invulnTimer > 0 && Math.floor(player.invulnTimer * 24) % 2 === 0,
  );
  return true;
}

/** Exposed for tooling/tests: the item ids with authored pixel appearances. */
export const PLAYER_PIXEL_ARMOR_IDS: readonly ItemId[] = [
  'copper_armor',
  'iron_armor',
  'gold_armor',
  'demonite_armor',
  'crimson_armor',
  'molten_armor',
  'necro_armor',
  'jungle_armor',
  'spider_armor',
  'hallowed_armor',
];

export const ALL_NPC_PIXEL_KINDS: readonly NpcKind[] = npcKindList;
