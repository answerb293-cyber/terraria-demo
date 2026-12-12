/**
 * v2.24.0 — Generic 16-bit pixel sprite compilation & cache engine.
 *
 * The engine is deliberately DOM-free at its core: an ASCII pixel matrix plus a
 * palette compile into a tightly packed RGBA buffer, then a non-chaining 4-way
 * pass paints a crisp one-pixel outline around every silhouette. Canvas work is
 * guarded by `typeof document`, so the pure rasteriser can be unit tested in
 * Node / Vitest without a browser implementation.
 */

export interface PixelSpriteGrid {
  readonly width: number;
  readonly height: number;
  readonly rows: readonly string[];
}

export type PixelPalette = Readonly<Record<string, string>>;

export interface PixelCanvasBuffer {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8ClampedArray;
}

export interface RgbaBytes {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const DEFAULT_OUTLINE_HEX = '#141016';
const MAX_CACHED_SPRITES = 512;

interface SpriteCacheEntry {
  readonly canvas: HTMLCanvasElement;
}

const spriteCache = new Map<string, SpriteCacheEntry>();
const whiteFlashCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

function clampByte(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** Parses `#rgb`, `#rgba`, `#rrggbb` and `#rrggbbaa`; returns opaque black on error. */
export function parsePixelHexColor(hex: string): RgbaBytes {
  const normalized = typeof hex === 'string' ? hex.trim() : '';
  if (normalized.startsWith('#')) {
    const body = normalized.slice(1);
    if (body.length === 3 || body.length === 4) {
      const r = Number.parseInt(body[0] ?? '0', 16);
      const g = Number.parseInt(body[1] ?? '0', 16);
      const b = Number.parseInt(body[2] ?? '0', 16);
      const a = body.length === 4 ? Number.parseInt(body[3] ?? 'f', 16) : 15;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) && !Number.isNaN(a)) {
        return { r: r * 17, g: g * 17, b: b * 17, a: a * 17 };
      }
    }
    if (body.length === 6 || body.length === 8) {
      const r = Number.parseInt(body.slice(0, 2), 16);
      const g = Number.parseInt(body.slice(2, 4), 16);
      const b = Number.parseInt(body.slice(4, 6), 16);
      const a = body.length === 8 ? Number.parseInt(body.slice(6, 8), 16) : 255;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) && !Number.isNaN(a)) {
        return { r, g, b, a };
      }
    }
  }
  return { r: 0, g: 0, b: 0, a: 255 };
}

function byteIndex(width: number, x: number, y: number): number {
  return (y * width + x) * 4;
}

function writeColor(
  pixels: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  color: RgbaBytes,
): void {
  const index = byteIndex(width, x, y);
  pixels[index] = color.r;
  pixels[index + 1] = color.g;
  pixels[index + 2] = color.b;
  pixels[index + 3] = color.a;
}

/**
 * Pure ASCII-grid rasteriser.
 *
 * `.` and spaces are transparent. Every other character is resolved through
 * `palette`; a missing palette entry is treated as transparent.
 *
 * The generated buffer is normally the same size as the grid. Sprite matrices
 * are authored with a transparent one-pixel border, which leaves room for the
 * automatic crisp outline. If a generic silhouette does touch the edge, the
 * outline pass expands the buffer by one pixel on all sides so no border can be
 * clipped or smeared.
 */
export function rasterizePixelGrid(
  grid: PixelSpriteGrid,
  palette: PixelPalette,
  outlineHex: string = DEFAULT_OUTLINE_HEX,
): PixelCanvasBuffer {
  const width = Math.max(0, Math.floor(Number.isFinite(grid.width) ? grid.width : 0));
  const height = Math.max(0, Math.floor(Number.isFinite(grid.height) ? grid.height : 0));
  const pixels = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const row = grid.rows[y] ?? '';
    for (let x = 0; x < width; x += 1) {
      const key = row[x] ?? '.';
      if (key === '.' || key === ' ') {
        continue;
      }
      const hex = palette[key];
      if (typeof hex !== 'string' || hex.length === 0) {
        continue;
      }
      writeColor(pixels, width, x, y, parsePixelHexColor(hex));
    }
  }

  const base: PixelCanvasBuffer = { width, height, pixels };
  return outlineHex.length > 0 ? applyAutoOutlineToBuffer(base, outlineHex) : base;
}

/**
 * Returns a new buffer with a crisp 1px, 4-connected outline added around every
 * opaque silhouette pixel. The outline pass is intentionally non-chaining: a
 * pixel may only be outlined if it *was* transparent in the source, so corners
 * and diagonals never get a fat two-pixel border.
 */
export function applyAutoOutlineToBuffer(
  buffer: PixelCanvasBuffer,
  outlineHex: string = DEFAULT_OUTLINE_HEX,
): PixelCanvasBuffer {
  const width = Math.max(0, Math.floor(Number.isFinite(buffer.width) ? buffer.width : 0));
  const height = Math.max(0, Math.floor(Number.isFinite(buffer.height) ? buffer.height : 0));
  const source = buffer.pixels;

  // If the silhouette touches an outer edge, expand by one transparent ring so
  // the 1px outline can never be clipped. Authored sprites already carry their
  // own padding, so they keep their exact authored dimensions.
  let needsOutlinePad = false;
  for (let y = 0; y < height && !needsOutlinePad; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = source[(y * width + x) * 4 + 3] ?? 0;
      if (alpha > 0 && (x === 0 || y === 0 || x === width - 1 || y === height - 1)) {
        needsOutlinePad = true;
        break;
      }
    }
  }

  const pad = needsOutlinePad ? 1 : 0;
  const paddedWidth = width + pad * 2;
  const paddedHeight = height + pad * 2;
  const pixels = new Uint8ClampedArray(paddedWidth * paddedHeight * 4);
  const mask = new Uint8Array(paddedWidth * paddedHeight);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const si = (y * width + x) * 4;
      const dx = x + pad;
      const dy = y + pad;
      const di = (dy * paddedWidth + dx) * 4;
      pixels[di] = source[si] ?? 0;
      pixels[di + 1] = source[si + 1] ?? 0;
      pixels[di + 2] = source[si + 2] ?? 0;
      pixels[di + 3] = source[si + 3] ?? 0;
      mask[dy * paddedWidth + dx] = (source[si + 3] ?? 0) > 0 ? 1 : 0;
    }
  }

  const outline = { ...parsePixelHexColor(outlineHex), a: 255 };

  for (let y = 0; y < paddedHeight; y += 1) {
    for (let x = 0; x < paddedWidth; x += 1) {
      const index = y * paddedWidth + x;
      if (mask[index] === 1) {
        continue;
      }
      const touchesOpaque =
        (y > 0 && mask[index - paddedWidth] === 1) ||
        (y + 1 < paddedHeight && mask[index + paddedWidth] === 1) ||
        (x > 0 && mask[index - 1] === 1) ||
        (x + 1 < paddedWidth && mask[index + 1] === 1);
      if (touchesOpaque) {
        writeColor(pixels, paddedWidth, x, y, outline);
      }
    }
  }

  return { width: paddedWidth, height: paddedHeight, pixels };
}

function createPixelCanvas(buffer: PixelCanvasBuffer): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (buffer.width <= 0 || buffer.height <= 0) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = buffer.width;
  canvas.height = buffer.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  const image = ctx.createImageData(buffer.width, buffer.height);
  image.data.set(buffer.pixels);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * LRU cache for fully compiled sprite canvases. Cache hits perform zero pixel
 * work; the cache is bounded to 512 frames and evicts the oldest entry.
 */
export function getCachedPixelSprite(
  cacheKey: string,
  grid: PixelSpriteGrid,
  palette: PixelPalette,
  outlineHex: string = DEFAULT_OUTLINE_HEX,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (typeof cacheKey !== 'string' || cacheKey.length === 0) {
    return null;
  }
  const existing = spriteCache.get(cacheKey);
  if (existing) {
    // Refresh LRU recency by re-inserting the key.
    spriteCache.delete(cacheKey);
    spriteCache.set(cacheKey, existing);
    return existing.canvas;
  }

  try {
    const buffer = rasterizePixelGrid(grid, palette, outlineHex);
    const canvas = createPixelCanvas(buffer);
    if (!canvas) {
      return null;
    }
    spriteCache.set(cacheKey, { canvas });
    while (spriteCache.size > MAX_CACHED_SPRITES) {
      const oldest = spriteCache.keys().next();
      if (oldest.done) {
        break;
      }
      spriteCache.delete(oldest.value);
    }
    return canvas;
  } catch {
    return null;
  }
}

/** Number of live entries; exposed for diagnostics and cache-bound tests. */
export function getPixelSpriteCacheSize(): number {
  return spriteCache.size;
}

/** Clears the compiled-canvas LRU (primarily useful in tests). */
export function clearPixelSpriteCache(): void {
  spriteCache.clear();
}

function getWhiteFlashSprite(sprite: HTMLCanvasElement): HTMLCanvasElement | null {
  const cached = whiteFlashCache.get(sprite);
  if (cached) {
    return cached;
  }
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = sprite.width;
  canvas.height = sprite.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'source-over';
  whiteFlashCache.set(sprite, canvas);
  return canvas;
}

/**
 * Integer-snapped, nearest-neighbour sprite blit with optional horizontal flip
 * and a pure-white impact flash. The destination is always rounded to whole
 * pixels and the scale is rounded to a whole number, keeping every source pixel
 * on the same integer grid.
 */
export function drawPixelSprite(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  destX: number,
  destY: number,
  scale: number,
  flipX = false,
  hitFlash = false,
): void {
  const safeScale = Math.max(1, Math.round(Number.isFinite(scale) ? scale : 1));
  const drawWidth = Math.max(1, Math.round(sprite.width * safeScale));
  const drawHeight = Math.max(1, Math.round(sprite.height * safeScale));
  const x = Math.round(Number.isFinite(destX) ? destX : 0);
  const y = Math.round(Number.isFinite(destY) ? destY : 0);

  let source: CanvasImageSource = sprite;
  if (hitFlash) {
    const flash = getWhiteFlashSprite(sprite);
    if (flash) {
      source = flash;
    }
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (flipX) {
    ctx.translate(x + drawWidth, y);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0, drawWidth, drawHeight);
  } else {
    ctx.drawImage(source, x, y, drawWidth, drawHeight);
  }
  ctx.restore();
  // Force the whole character pass to remain crisp even if the caller restores
  // a smoothing-enabled state inside its own save/restore.
  ctx.imageSmoothingEnabled = false;
}

/**
 * DOM-free raster fallback used by Node/Vitest and by browsers that fail to
 * allocate an offscreen canvas. Draws one integer-scaled rect per pixel so the
 * exact same authored palette stays visible without anti-aliasing.
 */
export function drawRasterizedPixelBuffer(
  ctx: CanvasRenderingContext2D,
  buffer: PixelCanvasBuffer,
  destX: number,
  destY: number,
  scale: number,
  flipX = false,
  hitFlash = false,
): void {
  const safeScale = Math.max(1, Math.round(Number.isFinite(scale) ? scale : 1));
  const x = Math.round(Number.isFinite(destX) ? destX : 0);
  const y = Math.round(Number.isFinite(destY) ? destY : 0);
  const width = Math.max(0, Math.floor(buffer.width));
  const height = Math.max(0, Math.floor(buffer.height));

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const index = (py * width + px) * 4;
      const alpha = buffer.pixels[index + 3] ?? 0;
      if (alpha <= 0) {
        continue;
      }
      const sourceX = flipX ? width - 1 - px : px;
      const r = hitFlash ? 255 : buffer.pixels[index] ?? 0;
      const g = hitFlash ? 255 : buffer.pixels[index + 1] ?? 0;
      const b = hitFlash ? 255 : buffer.pixels[index + 2] ?? 0;
      ctx.fillStyle = `rgb(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)})`;
      ctx.fillRect(x + sourceX * safeScale, y + py * safeScale, safeScale, safeScale);
    }
  }
  ctx.restore();
  ctx.imageSmoothingEnabled = false;
}
