import { describe, expect, it } from 'vitest';
import { TILE_SIZE } from '../src/constants';
import {
  getTileMaterialRamp,
  getTileOutlineHex,
  hexToRgba,
  hexToUnitRgb,
  TERRARIA_PALETTE,
  type MaterialColorRamp,
} from '../src/render/TerrariaPalette';
import {
  computeTileEdgeMask,
  computeTileInnerCornerMask,
  drawTerrariaTileFraming,
  type TileEdgeMask,
  type TileInnerCornerMask,
} from '../src/render/TerrariaVisuals';
import { TileType } from '../src/types';
import type { WorldData } from '../src/types';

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
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

function makeWorld(
  width: number,
  height: number,
  fill: TileType = TileType.Air,
): WorldData {
  const tiles = new Uint8Array(width * height);
  tiles.fill(fill);
  return {
    width,
    height,
    seed: 2600,
    tiles,
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(0),
  };
}

function setTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    throw new Error(`setTile out of bounds at (${tx}, ${ty})`);
  }
  world.tiles[ty * world.width + tx] = tile;
}

/** Simple perceptual luma on 0..255 sRGB bytes. */
function channelLuma(hex: string): number {
  const rgb = hexToUnitRgb(hex);
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) * 255;
}

interface PaintedRect {
  readonly fillStyle: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface RecordingCanvas {
  readonly ctx: CanvasRenderingContext2D;
  readonly rects: PaintedRect[];
}

function createRecordingCanvas(): RecordingCanvas {
  const rects: PaintedRect[] = [];
  let fillStyle = '#000000';

  const mock = {
    canvas: { width: 800, height: 600 },
    get fillStyle(): string {
      return fillStyle;
    },
    set fillStyle(value: string) {
      fillStyle = value;
    },
    fillRect(x: number, y: number, w: number, h: number): void {
      rects.push({ fillStyle, x, y, w, h });
    },
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    rects,
  };
}

function paintedWith(
  rects: readonly PaintedRect[],
  color: string,
): PaintedRect[] {
  return rects.filter(
    (rect: PaintedRect): boolean => rect.fillStyle.toLowerCase() === color.toLowerCase(),
  );
}

/* -------------------------------------------------------------------------- */
/* Master palette integrity                                                   */
/* -------------------------------------------------------------------------- */

describe('v2.6.0 master Terraria palette integrity', () => {
  it('pins the exact forest grass and dirt material ramps', () => {
    const grass: MaterialColorRamp = TERRARIA_PALETTE.forest.grass;
    const dirt: MaterialColorRamp = TERRARIA_PALETTE.forest.dirt;

    expect(grass).toEqual({
      highlight: '#86D94B',
      base: '#4EA634',
      shadow: '#2B6B2E',
      outline: '#1A3820',
    });
    expect(dirt).toEqual({
      highlight: '#B37952',
      base: '#915D3E',
      shadow: '#663D29',
      outline: '#3B2016',
    });
  });

  it('pins the exact forest background wall and lighting hexes', () => {
    expect(TERRARIA_PALETTE.forest.bg_wall).toEqual({
      dirt: '#4D3224',
      wood: '#593D2D',
      edge_shadow: '#24150F',
    });
    expect(TERRARIA_PALETTE.forest.lighting).toEqual({
      day: '#FFFDF5',
      dusk: '#FF9E66',
      night: '#1D2747',
    });
  });

  it('pins the exact cavern stone, background wall and lighting hexes', () => {
    expect(TERRARIA_PALETTE.cavern.stone).toEqual({
      highlight: '#8D96A6',
      base: '#636A78',
      shadow: '#424754',
      outline: '#232530',
    });
    expect(TERRARIA_PALETTE.cavern.bg_wall).toEqual({
      stone_detail: '#343845',
      stone_base: '#242733',
    });
    expect(TERRARIA_PALETTE.cavern.lighting).toEqual({
      ambient_dark: '#0C0E14',
      torch_core: '#FFE38C',
      torch_falloff: '#FF8533',
      glow_crystal: '#33C6FF',
    });
  });

  it('parses hex colors into unit RGB and falls back to white on malformed input', () => {
    const orange = hexToUnitRgb('#FF8000');
    expect(orange.r).toBe(1);
    expect(orange.g).toBeCloseTo(128 / 255, 10);
    expect(orange.b).toBe(0);

    const lowerCase = hexToUnitRgb('#86d94b');
    const upperCase = hexToUnitRgb('#86D94B');
    expect(lowerCase).toEqual(upperCase);

    expect(hexToUnitRgb('#000000')).toEqual({ r: 0, g: 0, b: 0 });
    expect(hexToUnitRgb('malformed')).toEqual({ r: 1, g: 1, b: 1 });
    expect(hexToUnitRgb('#FFF')).toEqual({ r: 1, g: 1, b: 1 });
    expect(hexToUnitRgb('#12345G')).toEqual({ r: 1, g: 1, b: 1 });
  });

  it('formats rgba strings, clamps alpha to [0, 1] and falls back on malformed hex', () => {
    expect(hexToRgba('#86D94B', 0.5)).toBe('rgba(134, 217, 75, 0.5)');
    expect(hexToRgba('#86D94B', 2)).toBe('rgba(134, 217, 75, 1)');
    expect(hexToRgba('#86D94B', -0.25)).toBe('rgba(134, 217, 75, 0)');
    expect(hexToRgba('#86D94B', Number.NaN)).toBe('rgba(134, 217, 75, 1)');
    expect(hexToRgba('#86D94B', Number.POSITIVE_INFINITY)).toBe(
      'rgba(134, 217, 75, 1)',
    );
    expect(hexToRgba('nope', 0.5)).toBe('rgba(255, 255, 255, 0.5)');
  });

  it('keeps background walls 30-65% darker than their foreground materials', () => {
    const pairs: readonly { readonly bg: string; readonly fg: string }[] = [
      {
        bg: TERRARIA_PALETTE.forest.bg_wall.dirt,
        fg: TERRARIA_PALETTE.forest.dirt.base,
      },
      {
        bg: TERRARIA_PALETTE.cavern.bg_wall.stone_base,
        fg: TERRARIA_PALETTE.cavern.stone.base,
      },
    ];

    for (const pair of pairs) {
      const bgLuma = channelLuma(pair.bg);
      const fgLuma = channelLuma(pair.fg);
      const ratio = bgLuma / fgLuma;

      expect(fgLuma).toBeGreaterThan(0);
      expect(bgLuma).toBeLessThan(fgLuma);
      expect(ratio).toBeGreaterThanOrEqual(0.35);
      expect(ratio).toBeLessThanOrEqual(0.7);
    }
  });

  it('maps Grass, Dirt and Stone to their exact material ramps and ores to null', () => {
    expect(getTileMaterialRamp(TileType.Grass)).toBe(
      TERRARIA_PALETTE.forest.grass,
    );
    expect(getTileMaterialRamp(TileType.Dirt)).toBe(
      TERRARIA_PALETTE.forest.dirt,
    );
    expect(getTileMaterialRamp(TileType.Stone)).toBe(
      TERRARIA_PALETTE.cavern.stone,
    );

    const ramps: readonly MaterialColorRamp[] = [
      TERRARIA_PALETTE.forest.grass,
      TERRARIA_PALETTE.forest.dirt,
      TERRARIA_PALETTE.cavern.stone,
    ];
    for (const ramp of ramps) {
      for (const hex of [ramp.highlight, ramp.base, ramp.shadow, ramp.outline]) {
        expect(hex).not.toBe('#000000');
      }
    }

    expect(getTileMaterialRamp(TileType.CopperOre)).toBeNull();
    expect(getTileMaterialRamp(TileType.IronOre)).toBeNull();
    expect(getTileMaterialRamp(TileType.GoldOre)).toBeNull();
    expect(getTileMaterialRamp(TileType.Air)).toBeNull();
    expect(getTileMaterialRamp(TileType.Torch)).toBeNull();
  });

  it('maps outlines for terrain and every ore without ever returning pure black', () => {
    const terrainOutlines: readonly { readonly tile: TileType; readonly hex: string }[] = [
      { tile: TileType.Grass, hex: '#1A3820' },
      { tile: TileType.Dirt, hex: '#3B2016' },
      { tile: TileType.MudBlock, hex: '#3B2016' },
      { tile: TileType.Wood, hex: '#3B2016' },
      { tile: TileType.Stone, hex: '#232530' },
    ];
    const oreTiles: readonly TileType[] = [
      TileType.CopperOre,
      TileType.IronOre,
      TileType.DemoniteOre,
      TileType.MythrilOre,
      TileType.AdamantiteOre,
      TileType.GoldOre,
      TileType.GemOre,
    ];

    for (const entry of terrainOutlines) {
      expect(getTileOutlineHex(entry.tile)).toBe(entry.hex);
      expect(getTileOutlineHex(entry.tile)).not.toBe('#000000');
    }
    for (const ore of oreTiles) {
      expect(getTileOutlineHex(ore)).toBe('#232530');
      expect(getTileOutlineHex(ore)).not.toBe('#000000');
    }
    expect(getTileOutlineHex(TileType.Air)).not.toBe('#000000');
  });
});

/* -------------------------------------------------------------------------- */
/* Concave inner corner detection                                             */
/* -------------------------------------------------------------------------- */

describe('v2.6.0 concave inner corner detection', () => {
  it('reports no inner corners for an enclosed 3x3 solid interior tile', () => {
    const world = makeWorld(5, 5, TileType.Dirt);
    const inner: TileInnerCornerMask = computeTileInnerCornerMask(world, 2, 2);
    const edges: TileEdgeMask = computeTileEdgeMask(world, 2, 2);

    expect(inner).toEqual({
      topLeft: false,
      topRight: false,
      bottomLeft: false,
      bottomRight: false,
    });
    expect(edges).toEqual({
      top: false,
      bottom: false,
      left: false,
      right: false,
    });
  });

  it('detects only topLeft when the top-left diagonal is air', () => {
    const world = makeWorld(5, 5, TileType.Dirt);
    setTile(world, 1, 1, TileType.Air);

    expect(computeTileInnerCornerMask(world, 2, 2)).toEqual({
      topLeft: true,
      topRight: false,
      bottomLeft: false,
      bottomRight: false,
    });
  });

  it('detects only topRight when the top-right diagonal is air', () => {
    const world = makeWorld(5, 5, TileType.Dirt);
    setTile(world, 3, 1, TileType.Air);

    expect(computeTileInnerCornerMask(world, 2, 2)).toEqual({
      topLeft: false,
      topRight: true,
      bottomLeft: false,
      bottomRight: false,
    });
  });

  it('detects only bottomLeft on an L-shaped ledge', () => {
    const world = makeWorld(5, 5, TileType.Dirt);
    setTile(world, 1, 3, TileType.Air);

    expect(computeTileInnerCornerMask(world, 2, 2)).toEqual({
      topLeft: false,
      topRight: false,
      bottomLeft: true,
      bottomRight: false,
    });
  });

  it('detects only bottomRight on a cave ceiling notch', () => {
    const world = makeWorld(5, 5, TileType.Dirt);
    setTile(world, 3, 3, TileType.Air);

    expect(computeTileInnerCornerMask(world, 2, 2)).toEqual({
      topLeft: false,
      topRight: false,
      bottomLeft: false,
      bottomRight: true,
    });
  });

  it('never false-triggers an inner corner on an exposed outer corner', () => {
    const world = makeWorld(5, 5, TileType.Dirt);
    setTile(world, 2, 1, TileType.Air);
    setTile(world, 1, 2, TileType.Air);
    setTile(world, 1, 1, TileType.Air);

    const inner = computeTileInnerCornerMask(world, 2, 2);
    expect(inner.topLeft).toBe(false);
    expect(inner).toEqual({
      topLeft: false,
      topRight: false,
      bottomLeft: false,
      bottomRight: false,
    });

    expect(computeTileEdgeMask(world, 2, 2).top).toBe(true);
    expect(computeTileEdgeMask(world, 2, 2).left).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Seamless exposed-only framing & side turf drape                            */
/* -------------------------------------------------------------------------- */

describe('v2.6.0 seamless exposed-only framing and turf drape', () => {
  it('paints zero Dirt outline pixels on a fully enclosed interior tile', () => {
    const world = makeWorld(7, 7, TileType.Dirt);
    const canvas = createRecordingCanvas();

    drawTerrariaTileFraming(canvas.ctx, world, 3, 3, 64, 64);

    expect(canvas.rects.length).toBeGreaterThan(0);
    expect(paintedWith(canvas.rects, '#3B2016')).toHaveLength(0);
    expect(paintedWith(canvas.rects, '#1A3820')).toHaveLength(0);
  });

  it('drapes grass turf down an exposed left ledge with outline and highlight pixels', () => {
    const world = makeWorld(7, 7, TileType.Dirt);
    setTile(world, 2, 2, TileType.Grass);
    setTile(world, 2, 1, TileType.Air);
    setTile(world, 1, 2, TileType.Air);
    setTile(world, 1, 1, TileType.Air);
    const canvas = createRecordingCanvas();
    const screenX = 32;
    const screenY = 80;

    drawTerrariaTileFraming(canvas.ctx, world, 2, 2, screenX, screenY);

    const outlines = paintedWith(canvas.rects, '#1A3820');
    expect(outlines.length).toBeGreaterThan(0);
    // Full-width 1px top outline.
    expect(
      outlines.some(
        (rect: PaintedRect): boolean =>
          rect.x === screenX && rect.y === screenY && rect.w === TILE_SIZE && rect.h === 1,
      ),
    ).toBe(true);
    // 1px side outline running down the exposed left ledge.
    expect(
      outlines.some(
        (rect: PaintedRect): boolean =>
          rect.x === screenX && rect.y > screenY && rect.h >= 1,
      ),
    ).toBe(true);

    // Side drape: 2-3px wide base band hugging the left edge.
    expect(
      canvas.rects.some(
        (rect: PaintedRect): boolean =>
          rect.fillStyle === '#4EA634' &&
          rect.x === screenX + 1 &&
          rect.y > screenY &&
          rect.w >= 2 &&
          rect.h === 1,
      ),
    ).toBe(true);
    // Side drape: bright highlight teeth below the top fringe row.
    expect(
      canvas.rects.some(
        (rect: PaintedRect): boolean =>
          rect.fillStyle === '#86D94B' &&
          rect.x === screenX + 1 &&
          rect.y >= screenY + 2 &&
          rect.h === 1,
      ),
    ).toBe(true);
  });

  it('grows a grassy lip across an air-exposed Dirt tile that touches Grass', () => {
    const world = makeWorld(7, 7, TileType.Dirt);
    setTile(world, 2, 2, TileType.Dirt);
    setTile(world, 1, 2, TileType.Grass);
    setTile(world, 2, 1, TileType.Air);
    const canvas = createRecordingCanvas();
    const screenX = 32;
    const screenY = 64;

    drawTerrariaTileFraming(canvas.ctx, world, 2, 2, screenX, screenY);

    const lipOutlines = paintedWith(canvas.rects, '#1A3820').filter(
      (rect: PaintedRect): boolean =>
        rect.y === screenY &&
        rect.h === 1 &&
        rect.x >= screenX &&
        rect.x < screenX + TILE_SIZE,
    );
    const lipBases = paintedWith(canvas.rects, '#4EA634').filter(
      (rect: PaintedRect): boolean =>
        rect.y === screenY + 1 &&
        rect.x >= screenX &&
        rect.x < screenX + TILE_SIZE,
    );

    expect(lipOutlines.length).toBeGreaterThan(0);
    expect(lipBases.length).toBeGreaterThan(0);
    expect(lipBases.some((rect: PaintedRect): boolean => rect.h >= 1)).toBe(
      true,
    );
  });
});

describe('v2.6.0 package version', () => {
  it('reports a version at or above 2.6.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.(?:[6-9]|\d{2,})\.\d+$/);
  });
});
