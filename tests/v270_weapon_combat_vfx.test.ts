import { describe, expect, it } from 'vitest';
import {
  computeEaseOutSwingAngle,
  computeRecoilOffset,
  createSlashArcEffect,
  drawTerrariaSlashArcs,
  getTileDebrisColor,
  isAimedWeaponItem,
  resolveWeaponSlashElement,
  SLASH_PALETTES,
  updateSlashArcs,
  type SlashColorTriad,
} from '../src/render/WeaponCombatVfx';
import { drawEnhancedParticles } from '../src/render/WeaponVfx';
import { TERRARIA_PALETTE } from '../src/render/TerrariaPalette';
import { TileType } from '../src/types';
import type {
  ItemId,
  Particle,
  SlashArcEffect,
  SlashElement,
} from '../src/types';

// Vite exposes `?raw` imports through `import.meta.glob`. Declared locally so
// this test does not depend on the project's ambient Vite client typings.
declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

interface PackageManifest {
  readonly version: string;
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageManifest(): PackageManifest {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json through import.meta.glob');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('package.json did not parse to an object');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('package.json is missing a string version field');
  }
  return { version };
}

/* -------------------------------------------------------------------------- */
/* Recording Canvas 2D context                                                */
/* -------------------------------------------------------------------------- */

interface PaintedRect {
  readonly fillStyle: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface FillRecord {
  readonly fillStyle: string;
  readonly composite: GlobalCompositeOperation;
}

interface ArcRecord {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

interface RecordingContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly rects: PaintedRect[];
  readonly fills: FillRecord[];
  readonly arcs: ArcRecord[];
}

function createRecordingContext(): RecordingContext {
  const rects: PaintedRect[] = [];
  const fills: FillRecord[] = [];
  const arcs: ArcRecord[] = [];
  let fillStyle = '#000000';
  let composite: GlobalCompositeOperation = 'source-over';
  let smoothing = true;

  const mock = {
    canvas: { width: 800, height: 600 },
    get fillStyle(): string {
      return fillStyle;
    },
    set fillStyle(value: string) {
      fillStyle = value;
    },
    get globalAlpha(): number {
      return 1;
    },
    set globalAlpha(_value: number) {
      // Alpha is irrelevant to the geometry assertions.
    },
    get globalCompositeOperation(): GlobalCompositeOperation {
      return composite;
    },
    set globalCompositeOperation(value: GlobalCompositeOperation) {
      composite = value;
    },
    get imageSmoothingEnabled(): boolean {
      return smoothing;
    },
    set imageSmoothingEnabled(value: boolean) {
      smoothing = value;
    },
    save(): void {},
    restore(): void {},
    beginPath(): void {},
    moveTo(_x: number, _y: number): void {},
    lineTo(_x: number, _y: number): void {},
    closePath(): void {},
    fill(): void {
      fills.push({ fillStyle, composite });
    },
    fillRect(x: number, y: number, w: number, h: number): void {
      rects.push({ fillStyle, x, y, w, h });
    },
    arc(
      x: number,
      y: number,
      radius: number,
      _startAngle: number,
      _endAngle: number,
      _counterclockwise?: boolean,
    ): void {
      arcs.push({ x, y, radius });
    },
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    rects,
    fills,
    arcs,
  };
}

function expectSlashTriad(
  element: SlashElement,
  expected: SlashColorTriad,
): void {
  const actual: SlashColorTriad = SLASH_PALETTES[element];
  expect(actual).toEqual(expected);
}

/* -------------------------------------------------------------------------- */
/* 1. Four-element, three-layer slash palette                                 */
/* -------------------------------------------------------------------------- */

describe('v2.7.0 four-element three-layer slash palette', () => {
  it('pins the exact fire triad from white-hot core to dark rim', () => {
    expectSlashTriad('fire', {
      core: '#FFF4B8',
      main: '#FF7B1A',
      edge: '#B8220A',
    });
  });

  it('pins the exact shadow triad', () => {
    expectSlashTriad('shadow', {
      core: '#F2C2FF',
      main: '#9B30FF',
      edge: '#3D0B6B',
    });
  });

  it('pins the exact terra triad', () => {
    expectSlashTriad('terra', {
      core: '#D9FFF0',
      main: '#2CE8A2',
      edge: '#0B6E5B',
    });
  });

  it('pins the exact hallowed triad', () => {
    expectSlashTriad('hallowed', {
      core: '#FFFFFF',
      main: '#FFE45E',
      edge: '#FF5CA8',
    });
  });

  it('resolves representative weapons across all four slash elements', () => {
    const cases: readonly {
      readonly item: ItemId;
      readonly element: SlashElement;
    }[] = [
      { item: 'molten_sword', element: 'fire' },
      { item: 'demonite_sword', element: 'shadow' },
      { item: 'terra_blade', element: 'terra' },
      { item: 'excalibur', element: 'hallowed' },
    ];

    for (const entry of cases) {
      expect(resolveWeaponSlashElement(entry.item)).toBe(entry.element);
    }
  });

  it('marks bows, guns, staves and spears as aimed weapons', () => {
    const aimed: readonly ItemId[] = [
      'wood_bow',
      'molten_bow',
      'vortex_beater',
      'star_staff',
      'solar_eruption',
    ];

    for (const item of aimed) {
      expect(isAimedWeaponItem(item)).toBe(true);
    }
  });

  it('keeps melee swords and pickaxes out of the aimed weapon set', () => {
    const melee: readonly ItemId[] = ['terra_blade', 'iron_pickaxe'];

    for (const item of melee) {
      expect(isAimedWeaponItem(item)).toBe(false);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Ease-out swing kinematics and cursor recoil                             */
/* -------------------------------------------------------------------------- */

describe('v2.7.0 ease-out swing kinematics', () => {
  it('sweeps monotonically from overhead to follow-through when facing right', () => {
    const samples: readonly number[] = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
    let previous = Number.NEGATIVE_INFINITY;

    for (const progress of samples) {
      const angle = computeEaseOutSwingAngle(progress, 1);
      expect(angle).toBeGreaterThan(previous);
      previous = angle;
    }

    expect(computeEaseOutSwingAngle(0, 1)).toBeLessThan(-1.2);
    expect(computeEaseOutSwingAngle(1, 1)).toBeGreaterThan(1.0);
  });

  it('mirrors the whole sweep cleanly when facing left', () => {
    const samples: readonly number[] = [0, 0.25, 0.5, 0.75, 1];

    for (const progress of samples) {
      const right = computeEaseOutSwingAngle(progress, 1);
      const left = computeEaseOutSwingAngle(progress, -1);
      expect(left).toBeCloseTo(-right, 12);
    }
  });

  it('moves much faster in the first half than the second half (ease-out snap)', () => {
    const start = computeEaseOutSwingAngle(0, 1);
    const midpoint = computeEaseOutSwingAngle(0.5, 1);
    const end = computeEaseOutSwingAngle(1, 1);
    const firstHalf = midpoint - start;
    const secondHalf = end - midpoint;

    expect(firstHalf).toBeGreaterThan(0);
    expect(secondHalf).toBeGreaterThan(0);
    expect(firstHalf).toBeGreaterThan(secondHalf * 3);
  });
});

describe('v2.7.0 cursor recoil offset', () => {
  it('returns zero offset for expired, negative or malformed timers', () => {
    expect(computeRecoilOffset(0, 0.2, 0)).toEqual({ dx: 0, dy: 0 });
    expect(computeRecoilOffset(-0.1, 0.2, 0)).toEqual({ dx: 0, dy: 0 });
    expect(computeRecoilOffset(0.1, 0, 0)).toEqual({ dx: 0, dy: 0 });
    expect(computeRecoilOffset(Number.NaN, 0.2, 0)).toEqual({ dx: 0, dy: 0 });
  });

  it('kicks strictly opposite the aim direction', () => {
    const aimingRight = computeRecoilOffset(0.2, 0.2, 0);
    const aimingLeft = computeRecoilOffset(0.2, 0.2, Math.PI);

    expect(aimingRight.dx).toBeLessThan(0);
    expect(aimingRight.dx).toBeCloseTo(-4.5, 10);
    expect(aimingRight.dy).toBeCloseTo(0, 10);

    expect(aimingLeft.dx).toBeGreaterThan(0);
    expect(aimingLeft.dx).toBeCloseTo(4.5, 10);
    expect(aimingLeft.dy).toBeCloseTo(0, 10);
  });

  it('decays smoothly and monotonically as the recoil timer drains', () => {
    const timers: readonly number[] = [0.2, 0.15, 0.1, 0.05];
    let previousDx = Number.NEGATIVE_INFINITY;

    for (const timer of timers) {
      const offset = computeRecoilOffset(timer, 0.2, 0);
      expect(offset.dx).toBeLessThan(0);
      expect(offset.dx).toBeGreaterThan(previousDx);
      previousDx = offset.dx;
    }

    const strong = computeRecoilOffset(0.18, 0.2, 0);
    const weak = computeRecoilOffset(0.06, 0.2, 0);
    expect(Math.abs(strong.dx)).toBeGreaterThan(Math.abs(weak.dx));
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Tile debris main colors                                                 */
/* -------------------------------------------------------------------------- */

describe('v2.7.0 tile debris main color', () => {
  it('aligns Grass, Dirt and Stone with the master Terraria palette', () => {
    expect(getTileDebrisColor(TileType.Grass)).toBe(
      TERRARIA_PALETTE.forest.grass.base,
    );
    expect(getTileDebrisColor(TileType.Grass)).toBe('#4EA634');

    expect(getTileDebrisColor(TileType.Dirt)).toBe(
      TERRARIA_PALETTE.forest.dirt.base,
    );
    expect(getTileDebrisColor(TileType.Dirt)).toBe('#915D3E');

    expect(getTileDebrisColor(TileType.Stone)).toBe(
      TERRARIA_PALETTE.cavern.stone.base,
    );
    expect(getTileDebrisColor(TileType.Stone)).toBe('#636A78');
  });

  it('maps ores to distinct valid hex colors', () => {
    const ores: readonly TileType[] = [
      TileType.GoldOre,
      TileType.DemoniteOre,
      TileType.Hellstone,
      TileType.GemOre,
    ];
    const colors: readonly string[] = ores.map((tile: TileType): string =>
      getTileDebrisColor(tile),
    );

    expect(new Set(colors).size).toBe(ores.length);
    for (const color of colors) {
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(color).not.toBe('#000000');
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Three-layer additive slash arc lifecycle and renderer                   */
/* -------------------------------------------------------------------------- */

describe('v2.7.0 slash arc lifecycle', () => {
  it('creates short-lived arcs with tiered radii', () => {
    const items: readonly ItemId[] = [
      'copper_sword',
      'demonite_sword',
      'excalibur',
      'solar_eruption',
      'terra_blade',
      'wood_sword',
    ];

    for (const item of items) {
      const arc = createSlashArcEffect(32, 64, 1, item);
      expect(arc.maxAge).toBeGreaterThan(0.15);
      expect(arc.maxAge).toBeLessThan(0.25);
      expect(arc.age).toBe(0);
    }

    const terra = createSlashArcEffect(100, 100, 1, 'terra_blade', 0.3);
    const copper = createSlashArcEffect(100, 100, 1, 'copper_sword', 0.3);

    expect(terra.radius).toBeGreaterThan(copper.radius);
    expect(terra.element).toBe('terra');
    expect(terra.aimAngle).toBe(0.3);
  });

  it('advances age while preserving the same array and live arcs', () => {
    const arcs: SlashArcEffect[] = [
      createSlashArcEffect(10, 20, 1, 'terra_blade'),
    ];
    const reference = arcs;
    arcs[0].age = 0.1;

    updateSlashArcs(arcs, 0.03);

    expect(arcs).toBe(reference);
    expect(arcs).toHaveLength(1);
    expect(arcs[0].age).toBeCloseTo(0.13, 10);
  });

  it('compacts expired arcs in place without reallocating', () => {
    const first = createSlashArcEffect(4, 8, 1, 'terra_blade');
    const expired = createSlashArcEffect(4, 8, 1, 'copper_sword');
    const third = createSlashArcEffect(4, 8, 1, 'excalibur');
    expired.age = 0.16;

    const arcs: SlashArcEffect[] = [first, expired, third];
    const reference = arcs;

    updateSlashArcs(arcs, 0.05);

    expect(arcs).toBe(reference);
    expect(arcs).toHaveLength(2);
    expect(arcs[0]).toBe(first);
    expect(arcs[1]).toBe(third);
    expect(arcs[0].age).toBeCloseTo(0.05, 10);
    expect(arcs[1].age).toBeCloseTo(0.05, 10);
  });
});

describe('v2.7.0 three-layer additive slash renderer', () => {
  function makeLiveArc(): SlashArcEffect {
    const arc = createSlashArcEffect(120.4, 80.7, 1, 'terra_blade', 0);
    arc.age = 0.09;
    return arc;
  }

  it('paints all three triad colors additively with smoothing disabled and no arcs', () => {
    const canvas = createRecordingContext();
    const arc = makeLiveArc();

    drawTerrariaSlashArcs(canvas.ctx, [arc], 1234);

    expect(canvas.ctx.globalCompositeOperation).toBe('lighter');
    expect(canvas.ctx.imageSmoothingEnabled).toBe(false);
    expect(canvas.arcs).toHaveLength(0);

    const styles: readonly string[] = canvas.fills.map(
      (fill: FillRecord): string => fill.fillStyle,
    );
    expect(canvas.fills).toHaveLength(3);
    expect(new Set(styles)).toEqual(
      new Set(['#0B6E5B', '#2CE8A2', '#D9FFF0']),
    );
    for (const fill of canvas.fills) {
      expect(fill.composite).toBe('lighter');
    }
  });

  it('renders integer-aligned 2x2 pixel sparks with zero arc calls', () => {
    const canvas = createRecordingContext();
    const arc = makeLiveArc();

    drawTerrariaSlashArcs(canvas.ctx, [arc], 1234);

    expect(canvas.arcs).toHaveLength(0);
    expect(canvas.rects).toHaveLength(5);
    for (const rect of canvas.rects) {
      expect(rect.w).toBe(2);
      expect(rect.h).toBe(2);
      expect(Number.isInteger(rect.x)).toBe(true);
      expect(Number.isInteger(rect.y)).toBe(true);
      expect(rect.fillStyle).toBe('#D9FFF0');
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Hard-edge 2x2 / 4x4 pixel dust renderer                                 */
/* -------------------------------------------------------------------------- */

function makeParticles(): Particle[] {
  return [
    {
      x: 12.3,
      y: 18.8,
      vx: 0,
      vy: 0,
      color: '#915D3E',
      size: 4,
      life: 1,
      maxLife: 1,
      gravity: 0,
    },
    {
      x: 24.6,
      y: 30.2,
      vx: 0,
      vy: 0,
      color: '#636A78',
      size: 1.5,
      life: 0.5,
      maxLife: 1,
      gravity: 0,
    },
    {
      x: 36.1,
      y: 42.9,
      vx: 0,
      vy: 0,
      color: '#FF7B1A',
      size: 2,
      life: 0.8,
      maxLife: 1,
      gravity: 0,
    },
    {
      x: 48.5,
      y: 54.4,
      vx: 0,
      vy: 0,
      color: '#33C6FF',
      size: 2,
      life: 0.2,
      maxLife: 1,
      gravity: 0,
    },
  ];
}

describe('v2.7.0 hard-edge 2x2 / 4x4 pixel dust renderer', () => {
  it('never draws arcs and disables image smoothing', () => {
    const canvas = createRecordingContext();

    drawEnhancedParticles(canvas.ctx, makeParticles());

    expect(canvas.arcs).toHaveLength(0);
    expect(canvas.ctx.imageSmoothingEnabled).toBe(false);
    expect(canvas.ctx.globalCompositeOperation).toBe('lighter');
  });

  it('uses only integer 2x2 or 4x4 blocks for debris and glowing dust', () => {
    const canvas = createRecordingContext();

    drawEnhancedParticles(canvas.ctx, makeParticles());

    expect(canvas.rects.length).toBeGreaterThan(0);
    const mainBlocks: readonly PaintedRect[] = canvas.rects.filter(
      (rect: PaintedRect): boolean => !(rect.w === 1 && rect.h === 1),
    );

    expect(mainBlocks.length).toBeGreaterThan(0);
    for (const rect of mainBlocks) {
      expect(Number.isInteger(rect.w)).toBe(true);
      expect(Number.isInteger(rect.h)).toBe(true);
      expect(rect.w).toBe(rect.h);
      expect(rect.w).toBeGreaterThanOrEqual(2);
      expect(rect.w).toBeLessThanOrEqual(4);
    }
    expect(mainBlocks.some((rect: PaintedRect): boolean => rect.w === 4)).toBe(
      true,
    );
    expect(mainBlocks.some((rect: PaintedRect): boolean => rect.w === 2)).toBe(
      true,
    );
  });

  it('adds 1px highlight and shade bevel accents only on 4x4 debris', () => {
    const canvas = createRecordingContext();

    drawEnhancedParticles(canvas.ctx, makeParticles());

    const bevels: readonly PaintedRect[] = canvas.rects.filter(
      (rect: PaintedRect): boolean => rect.w === 1 && rect.h === 1,
    );
    const styles: readonly string[] = bevels.map(
      (rect: PaintedRect): string => rect.fillStyle,
    );

    expect(bevels).toHaveLength(2);
    expect(styles).toContain('rgba(255, 255, 255, 0.28)');
    expect(styles).toContain('rgba(10, 14, 24, 0.30)');
    for (const rect of bevels) {
      expect(Number.isInteger(rect.x)).toBe(true);
      expect(Number.isInteger(rect.y)).toBe(true);
    }
  });
});

describe('v2.7.0 package version', () => {
  it('reports a version at or above 2.7.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.(?:[7-9]|\d{2,})\.\d+$/);
  });
});
