import {
  FOG_CELL_SIZE,
  MAP_MIN_ZOOM,
  clampMapViewport,
  collectMapMarkers,
  createDefaultMapViewport,
  ensureExploredFog,
  getExplorationPercent,
  getFogDimensions,
  isTileExplored,
  mapScreenToWorldTile,
  panMapViewport,
  worldTileToMapScreen,
  zoomMapViewportAt,
  type WorldMapMarker,
  type WorldMapMarkerKind,
  type WorldMapViewport,
} from '../systems/WorldMapSystem';
import { getMinimapTileRgba } from '../render/Renderer';
import { getBiomeAtTile, getBiomeLabel } from '../render/parallax';
import { TileType } from '../types';
import type { GameState, PylonBiome, WorldData } from '../types';

export interface WorldMapOverlayActions {
  onClose: () => void;
  onTeleportPylon?: (biome: PylonBiome) => void;
  onRevealAll?: () => void;
}

const MAP_CSS = `
.tr-worldmap-backdrop {
  position: absolute;
  inset: 0;
  z-index: 52;
  display: flex;
  align-items: stretch;
  justify-content: stretch;
  pointer-events: auto;
  background:
    radial-gradient(ellipse at 50% 42%, rgba(20, 35, 66, 0.18) 0%, rgba(2, 4, 9, 0.78) 68%, rgba(0, 0, 0, 0.92) 100%),
    repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.18) 0 2px, transparent 2px 4px);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  animation: trWorldMapIn 150ms ease-out;
  color: #d8e6fb;
  font-family: "Consolas", "Cascadia Mono", "Microsoft YaHei", monospace;
  font-size: 12px;
  line-height: 1.35;
  -webkit-font-smoothing: none;
}
.tr-worldmap-backdrop[hidden] { display: none !important; }
.tr-worldmap-shell {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(ellipse at 50% 0%, rgba(37, 62, 110, 0.28) 0%, transparent 58%),
    linear-gradient(180deg, rgba(7, 12, 24, 0.98) 0%, rgba(2, 5, 11, 0.99) 100%);
}
.tr-worldmap-shell::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  background:
    repeating-linear-gradient(0deg, rgba(180, 210, 255, 0.022) 0 1px, transparent 1px 3px),
    radial-gradient(ellipse at center, transparent 58%, rgba(0, 0, 0, 0.42) 100%);
}
.tr-worldmap-bar {
  position: relative;
  z-index: 5;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 9px 16px;
  border-bottom: 1px solid rgba(125, 170, 235, 0.22);
  background:
    linear-gradient(180deg, rgba(18, 30, 55, 0.96), rgba(7, 12, 24, 0.94));
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(178, 212, 255, 0.10);
}
.tr-worldmap-brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.tr-worldmap-title {
  color: #f2e6bf;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-shadow: 0 0 16px rgba(247, 206, 116, 0.22), 0 2px 0 #1c1407;
  white-space: nowrap;
}
.tr-worldmap-subtitle {
  color: #7086a8;
  font-size: 9px;
  letter-spacing: 0.22em;
  white-space: nowrap;
}
.tr-worldmap-badge {
  padding: 4px 11px;
  border: 1px solid rgba(247, 206, 116, 0.52);
  border-radius: 4px;
  background:
    linear-gradient(180deg, rgba(92, 68, 20, 0.72), rgba(38, 28, 9, 0.86));
  color: #ffe9a8;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.04em;
  white-space: nowrap;
  text-shadow: 0 0 10px rgba(251, 191, 36, 0.42), 0 1px 1px #000;
  box-shadow: inset 0 1px 0 rgba(255, 246, 205, 0.22), 0 2px 0 rgba(0, 0, 0, 0.35);
}
.tr-worldmap-zoom {
  padding: 3px 8px;
  border: 1px solid rgba(125, 170, 235, 0.30);
  border-radius: 4px;
  background: rgba(10, 18, 34, 0.82);
  color: #9fc3e8;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.tr-worldmap-spacer { flex: 1 1 auto; }
.tr-worldmap-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.tr-worldmap-btn {
  padding: 5px 10px;
  border: 1px solid rgba(128, 163, 210, 0.32);
  border-radius: 3px;
  background: linear-gradient(180deg, rgba(28, 44, 76, 0.92), rgba(12, 20, 37, 0.94));
  color: #d7e6fb;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  white-space: nowrap;
  cursor: pointer;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.7);
  box-shadow: inset 0 1px 0 rgba(190, 220, 255, 0.10), 0 2px 0 rgba(0, 0, 0, 0.30);
  transition: background 110ms ease, border-color 110ms ease, color 110ms ease, transform 110ms ease;
}
.tr-worldmap-btn:hover {
  border-color: rgba(247, 206, 116, 0.72);
  background: linear-gradient(180deg, rgba(58, 57, 40, 0.95), rgba(30, 25, 12, 0.96));
  color: #ffe9a8;
  transform: translateY(-1px);
}
.tr-worldmap-btn.is-close {
  border-color: rgba(196, 118, 118, 0.42);
  color: #f3c7c7;
}
.tr-worldmap-btn.is-close:hover {
  border-color: rgba(248, 113, 113, 0.82);
  background: linear-gradient(180deg, rgba(74, 25, 30, 0.95), rgba(36, 10, 14, 0.96));
  color: #ffe4e6;
}
.tr-worldmap-canvas-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  z-index: 2;
  overflow: hidden;
  background:
    radial-gradient(ellipse at center, rgba(17, 32, 58, 0.45) 0%, rgba(3, 6, 13, 0.96) 78%);
  box-shadow: inset 0 0 60px rgba(0, 0, 0, 0.55);
}
.tr-worldmap-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
  touch-action: none;
  image-rendering: pixelated;
}
.tr-worldmap-canvas.is-dragging { cursor: grabbing; }
.tr-worldmap-hover {
  position: absolute;
  z-index: 6;
  min-width: 138px;
  max-width: 260px;
  padding: 6px 9px 7px;
  border: 1px solid rgba(142, 190, 245, 0.44);
  border-radius: 5px;
  background: linear-gradient(170deg, rgba(11, 20, 38, 0.97), rgba(4, 8, 17, 0.98));
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(202, 228, 255, 0.09);
  pointer-events: none;
  font-size: 10px;
  line-height: 1.45;
}
.tr-worldmap-hover[hidden] { display: none !important; }
.tr-worldmap-hover-coord {
  color: #8fb6dd;
  font-size: 9px;
  letter-spacing: 0.06em;
}
.tr-worldmap-hover-status {
  margin-top: 1px;
  color: #a7f3d0;
  font-size: 11px;
  font-weight: 700;
}
.tr-worldmap-hover-status.is-unknown { color: #7c8aa3; }
.tr-worldmap-hover-mark {
  margin-top: 2px;
  color: #ffe08a;
  font-size: 10px;
  font-weight: 700;
}
.tr-worldmap-hover-mark[hidden] { display: none !important; }
.tr-worldmap-footer {
  position: relative;
  z-index: 5;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 7px 16px;
  border-top: 1px solid rgba(125, 170, 235, 0.20);
  background: linear-gradient(180deg, rgba(8, 14, 27, 0.96), rgba(3, 7, 14, 0.98));
  box-shadow: 0 -3px 14px rgba(0, 0, 0, 0.40), inset 0 1px 0 rgba(178, 212, 255, 0.07);
}
.tr-worldmap-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.tr-worldmap-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #9fb3cc;
  font-size: 10px;
  white-space: nowrap;
}
.tr-worldmap-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1px solid rgba(2, 6, 23, 0.7);
  box-shadow: 0 0 6px currentColor;
}
.tr-worldmap-dot.is-player { background: #f8fafc; color: #f8fafc; }
.tr-worldmap-dot.is-npc { background: #86efac; color: #86efac; }
.tr-worldmap-dot.is-boss { background: #ef4444; color: #ef4444; }
.tr-worldmap-dot.is-pylon { background: #67e8f9; color: #67e8f9; }
.tr-worldmap-dot.is-temple { background: #f59e0b; color: #f59e0b; }
.tr-worldmap-dot.is-aether { background: #e879f9; color: #e879f9; }
.tr-worldmap-hint {
  margin-left: auto;
  color: #798ba4;
  font-size: 10px;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.tr-worldmap-hint b { color: #e6c675; font-weight: 700; }
@keyframes trWorldMapIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (max-width: 760px) {
  .tr-worldmap-bar { padding: 7px 9px; gap: 6px 8px; }
  .tr-worldmap-subtitle { display: none; }
  .tr-worldmap-footer { padding: 6px 9px; }
  .tr-worldmap-hint { margin-left: 0; }
}
`;

const SKY_AIR: readonly [number, number, number] = [11, 27, 52];
const CAVE_AIR: readonly [number, number, number] = [12, 17, 27];
const HELL_AIR: readonly [number, number, number] = [43, 10, 18];
const UNEXPLORED_AIR: readonly [number, number, number] = [7, 11, 20];

const LIQUID_TILES: ReadonlySet<TileType> = new Set<TileType>([
  TileType.WaterTile,
  TileType.LavaTile,
  TileType.ShimmerLiquid,
]);

const LABEL_FONT = '600 10px "Microsoft YaHei", "Consolas", monospace';

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Full-screen, zoomable exploration map. The terrain is rasterised into a
 * compact offscreen canvas (one pixel per 4x4 tile fog cell) and only rebuilt
 * every 400ms or when the exploration percentage changes, so panning and
 * zooming stay smooth at 60 FPS.
 */
export class WorldMapOverlay {
  private readonly actions: WorldMapOverlayActions;
  private readonly style: HTMLStyleElement;
  private readonly backdrop: HTMLDivElement;
  private readonly shell: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly mapCtx: CanvasRenderingContext2D;
  private readonly badge: HTMLSpanElement;
  private readonly zoomLabel: HTMLSpanElement;
  private readonly canvasWrap: HTMLDivElement;
  private readonly hover: HTMLDivElement;
  private readonly hoverCoord: HTMLDivElement;
  private readonly hoverStatus: HTMLDivElement;
  private readonly hoverMark: HTMLDivElement;

  private state: GameState | null = null;
  private viewport: WorldMapViewport | null = null;
  private viewportWorldWidth = 0;
  private viewportWorldHeight = 0;
  private mapImageData: ImageData | null = null;
  private open = false;
  private rafId = 0;
  private lastTerrainAt = Number.NEGATIVE_INFINITY;
  private lastExplorePercent = -1;
  private lastZoomLabel = '';
  private destroyed = false;

  private dragging = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerX = -1;
  private pointerY = -1;

  constructor(container: HTMLElement, actions: WorldMapOverlayActions) {
    this.actions = actions;

    this.style = document.createElement('style');
    this.style.textContent = MAP_CSS;
    document.head.appendChild(this.style);

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'tr-worldmap-backdrop';
    this.backdrop.hidden = true;

    this.shell = document.createElement('div');
    this.shell.className = 'tr-worldmap-shell';

    const bar = document.createElement('div');
    bar.className = 'tr-worldmap-bar';

    const brand = document.createElement('div');
    brand.className = 'tr-worldmap-brand';
    const title = document.createElement('div');
    title.className = 'tr-worldmap-title';
    title.textContent = '世界地图';
    const subtitle = document.createElement('div');
    subtitle.className = 'tr-worldmap-subtitle';
    subtitle.textContent = 'WORLD MAP · EXPLORATION ATLAS';
    brand.append(title, subtitle);

    this.badge = document.createElement('span');
    this.badge.className = 'tr-worldmap-badge';
    this.badge.textContent = '探索度 0.0%';

    this.zoomLabel = document.createElement('span');
    this.zoomLabel.className = 'tr-worldmap-zoom';
    this.zoomLabel.textContent = '缩放 ×1.0';

    const spacer = document.createElement('span');
    spacer.className = 'tr-worldmap-spacer';

    const controls = document.createElement('div');
    controls.className = 'tr-worldmap-controls';
    const zoomIn = this.createBarButton('放大 +', '以光标/画面中心放大地图');
    zoomIn.addEventListener('click', () => this.nudgeZoom(1.35));
    const zoomOut = this.createBarButton('缩小 -', '缩小地图');
    zoomOut.addEventListener('click', () => this.nudgeZoom(1 / 1.35));
    const locate = this.createBarButton('定位玩家', '把视图快速移到玩家所在位置');
    locate.addEventListener('click', () => this.locatePlayer());
    const reset = this.createBarButton('全图复位', '回到完整世界总览（1×）');
    reset.addEventListener('click', () => this.resetView());
    const close = this.createBarButton('关闭 (M/Esc)', '关闭全屏地图');
    close.classList.add('is-close');
    close.addEventListener('click', () => this.requestClose());
    controls.append(zoomIn, zoomOut, locate, reset, close);

    bar.append(brand, this.badge, this.zoomLabel, spacer, controls);

    this.canvasWrap = document.createElement('div');
    this.canvasWrap.className = 'tr-worldmap-canvas-wrap';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'tr-worldmap-canvas';
    this.canvas.width = 1;
    this.canvas.height = 1;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('World map Canvas 2D context is unavailable');
    }
    this.ctx = ctx;

    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = 1;
    this.mapCanvas.height = 1;
    const mapCtx = this.mapCanvas.getContext('2d');
    if (!mapCtx) {
      throw new Error('World map offscreen Canvas 2D context is unavailable');
    }
    this.mapCtx = mapCtx;

    this.hover = document.createElement('div');
    this.hover.className = 'tr-worldmap-hover';
    this.hover.hidden = true;
    this.hoverCoord = document.createElement('div');
    this.hoverCoord.className = 'tr-worldmap-hover-coord';
    this.hoverStatus = document.createElement('div');
    this.hoverStatus.className = 'tr-worldmap-hover-status';
    this.hoverMark = document.createElement('div');
    this.hoverMark.className = 'tr-worldmap-hover-mark';
    this.hoverMark.hidden = true;
    this.hover.append(this.hoverCoord, this.hoverStatus, this.hoverMark);

    this.canvasWrap.append(this.canvas, this.hover);

    const footer = document.createElement('div');
    footer.className = 'tr-worldmap-footer';
    const legend = document.createElement('div');
    legend.className = 'tr-worldmap-legend';
    legend.innerHTML = [
      '<span class="tr-worldmap-legend-item"><i class="tr-worldmap-dot is-player"></i>玩家</span>',
      '<span class="tr-worldmap-legend-item"><i class="tr-worldmap-dot is-npc"></i>NPC</span>',
      '<span class="tr-worldmap-legend-item"><i class="tr-worldmap-dot is-boss"></i>Boss</span>',
      '<span class="tr-worldmap-legend-item"><i class="tr-worldmap-dot is-pylon"></i>晶塔</span>',
      '<span class="tr-worldmap-legend-item"><i class="tr-worldmap-dot is-temple"></i>神庙</span>',
      '<span class="tr-worldmap-legend-item"><i class="tr-worldmap-dot is-aether"></i>微光湖</span>',
    ].join('');
    const hint = document.createElement('span');
    hint.className = 'tr-worldmap-hint';
    hint.innerHTML = '滚轮缩放 · 拖拽平移 · <b>M/Esc</b> 关闭';
    footer.append(legend, hint);

    this.shell.append(bar, this.canvasWrap, footer);
    this.backdrop.appendChild(this.shell);
    container.appendChild(this.backdrop);

    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  /** Drives visibility and refreshes the cached terrain / live markers. */
  sync(state: GameState): void {
    if (this.destroyed) {
      return;
    }
    this.state = state;
    this.setOpen(state.worldMapOpen === true);
    if (this.open) {
      // An exploration reveal can happen while the map is open (e.g. a pylon
      // teleport), so force the terrain cache to catch up on the next frame.
      const percent = getExplorationPercent(state.world);
      if (percent !== this.lastExplorePercent) {
        this.lastTerrainAt = Number.NEGATIVE_INFINITY;
      }
    }
  }

  isOpen(): boolean {
    return this.open;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.stopLoop();
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.backdrop.remove();
    this.style.remove();
  }

  private createBarButton(label: string, title: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tr-worldmap-btn';
    button.textContent = label;
    button.title = title;
    return button;
  }

  private setOpen(open: boolean): void {
    if (open === this.open) {
      return;
    }
    this.open = open;
    this.backdrop.hidden = !open;
    if (!open) {
      this.stopLoop();
      this.endDrag();
      this.hideHover();
      return;
    }

    const state = this.state;
    if (state) {
      if (
        this.viewport === null ||
        this.viewportWorldWidth !== state.world.width ||
        this.viewportWorldHeight !== state.world.height
      ) {
        this.viewport = createDefaultMapViewport(state.world);
        this.viewportWorldWidth = state.world.width;
        this.viewportWorldHeight = state.world.height;
      } else {
        this.viewport = clampMapViewport(this.viewport, state.world);
      }
      this.lastTerrainAt = Number.NEGATIVE_INFINITY;
      this.lastExplorePercent = -1;
    }
    this.lastZoomLabel = '';
    this.resizeCanvas();
    this.startLoop();
  }

  private startLoop(): void {
    if (this.rafId !== 0 || this.destroyed) {
      return;
    }
    this.rafId = window.requestAnimationFrame(this.frame);
  }

  private stopLoop(): void {
    if (this.rafId !== 0) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private readonly frame = (time: number): void => {
    this.rafId = 0;
    if (!this.open || this.destroyed) {
      return;
    }
    const state = this.state;
    if (!state) {
      return;
    }
    this.resizeCanvas();
    const width = this.canvas.width;
    const height = this.canvas.height;
    if (width <= 1 || height <= 1) {
      this.rafId = window.requestAnimationFrame(this.frame);
      return;
    }

    const world = state.world;
    const viewport = this.ensureViewport(world);
    this.viewport = viewport;
    const percent = getExplorationPercent(world);
    if (
      time - this.lastTerrainAt >= 400 ||
      percent !== this.lastExplorePercent
    ) {
      this.refreshTerrain(world, percent);
      this.lastTerrainAt = time;
      this.lastExplorePercent = percent;
      this.badge.textContent = `探索度 ${percent.toFixed(1)}%`;
    }

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, width, height);

    this.drawTerrain(ctx, viewport, width, height);
    this.drawMarkers(ctx, state, viewport, width, height, time);

    const zoomText = `缩放 ×${viewport.zoom.toFixed(1)}`;
    if (zoomText !== this.lastZoomLabel) {
      this.lastZoomLabel = zoomText;
      this.zoomLabel.textContent = zoomText;
    }

    this.rafId = window.requestAnimationFrame(this.frame);
  };

  private ensureViewport(world: WorldData): WorldMapViewport {
    if (this.viewport === null) {
      return createDefaultMapViewport(world);
    }
    return clampMapViewport(this.viewport, world);
  }

  private resizeCanvas(): void {
    const width = Math.max(1, Math.round(this.canvas.clientWidth));
    const height = Math.max(1, Math.round(this.canvas.clientHeight));
    if (this.canvas.width !== width) {
      this.canvas.width = width;
    }
    if (this.canvas.height !== height) {
      this.canvas.height = height;
    }
  }

  /**
   * Rasterises one pixel per fog cell. Explored cells sample their 4x4 tile
   * block (centre first, then the most representative liquid/solid tile) and
   * reuse the renderer's packed minimap palette; unexplored cells become the
   * deep checkerboard fog.
   */
  private refreshTerrain(world: WorldData, percent: number): void {
    const { fogWidth, fogHeight } = getFogDimensions(world);
    if (this.mapCanvas.width !== fogWidth) {
      this.mapCanvas.width = fogWidth;
    }
    if (this.mapCanvas.height !== fogHeight) {
      this.mapCanvas.height = fogHeight;
    }
    let image = this.mapImageData;
    if (
      image === null ||
      image.width !== fogWidth ||
      image.height !== fogHeight
    ) {
      image = this.mapCtx.createImageData(fogWidth, fogHeight);
      this.mapImageData = image;
    }
    const data = image.data;
    const fog = ensureExploredFog(world);
    const tiles = world.tiles;
    const worldWidth = world.width;
    const worldHeight = world.height;
    const surfaceHeights = world.surfaceHeights;
    const defaultSurface = Math.max(1, Math.floor(worldHeight * 0.36));
    const underworldStart =
      world.underworldStartY ?? Math.floor(worldHeight * 0.82);

    for (let cellY = 0; cellY < fogHeight; cellY += 1) {
      const rowOffset = cellY * fogWidth;
      const baseTy = cellY * FOG_CELL_SIZE;
      for (let cellX = 0; cellX < fogWidth; cellX += 1) {
        const pixelIndex = (rowOffset + cellX) * 4;
        const cellIndex = rowOffset + cellX;
        const explored =
          (fog[cellIndex >> 3] & (1 << (cellIndex & 7))) !== 0;
        const checker = ((cellX + cellY) & 1) === 0 ? 0 : 5;

        if (!explored) {
          data[pixelIndex] = UNEXPLORED_AIR[0] + checker;
          data[pixelIndex + 1] = UNEXPLORED_AIR[1] + checker;
          data[pixelIndex + 2] = UNEXPLORED_AIR[2] + checker;
          data[pixelIndex + 3] = 255;
          continue;
        }

        const baseTx = cellX * FOG_CELL_SIZE;
        let chosen: TileType | null = null;

        // Prefer the 4x4 block centre, then the first liquid, then the first
        // solid tile. Air-only cells fall through to the layered background.
        const centerTx = baseTx + 2;
        const centerTy = baseTy + 2;
        if (centerTx < worldWidth && centerTy < worldHeight) {
          const centerTile = tiles[centerTy * worldWidth + centerTx] as TileType;
          if (centerTile !== TileType.Air) {
            chosen = centerTile;
          }
        }
        if (chosen === null) {
          let firstLiquid: TileType | null = null;
          let firstSolid: TileType | null = null;
          for (let dy = 0; dy < FOG_CELL_SIZE && chosen === null; dy += 1) {
            const ty = baseTy + dy;
            if (ty >= worldHeight) {
              break;
            }
            const tileRow = ty * worldWidth;
            for (let dx = 0; dx < FOG_CELL_SIZE; dx += 1) {
              const tx = baseTx + dx;
              if (tx >= worldWidth) {
                break;
              }
              const tile = tiles[tileRow + tx] as TileType;
              if (tile === TileType.Air) {
                continue;
              }
              if (LIQUID_TILES.has(tile)) {
                if (firstLiquid === null) {
                  firstLiquid = tile;
                }
              } else if (firstSolid === null) {
                firstSolid = tile;
              }
            }
          }
          chosen = firstLiquid ?? firstSolid;
        }

        const rgba =
          chosen === null ? null : getMinimapTileRgba(chosen, false);
        if (rgba !== null) {
          data[pixelIndex] = rgba[0];
          data[pixelIndex + 1] = rgba[1];
          data[pixelIndex + 2] = rgba[2];
          data[pixelIndex + 3] = 255;
          continue;
        }

        const surfaceTx = clamp(baseTx, 0, Math.max(0, surfaceHeights.length - 1));
        const surfaceY =
          surfaceHeights.length > 0
            ? (surfaceHeights[surfaceTx] ?? defaultSurface)
            : defaultSurface;
        const base =
          baseTy >= underworldStart
            ? HELL_AIR
            : baseTy < surfaceY
              ? SKY_AIR
              : CAVE_AIR;
        data[pixelIndex] = base[0] + checker;
        data[pixelIndex + 1] = base[1] + checker;
        data[pixelIndex + 2] = base[2] + checker;
        data[pixelIndex + 3] = 255;
      }
    }

    this.mapCtx.putImageData(image, 0, 0);
    this.lastExplorePercent = percent;
  }

  private drawTerrain(
    ctx: CanvasRenderingContext2D,
    viewport: WorldMapViewport,
    width: number,
    height: number,
  ): void {
    const state = this.state;
    if (!state || this.mapCanvas.width <= 1 || this.mapCanvas.height <= 1) {
      return;
    }
    const world = state.world;
    const origin = worldTileToMapScreen(viewport, world, width, height, 0, 0);
    const unit = worldTileToMapScreen(viewport, world, width, height, 1, 0);
    const scale = Math.max(1e-6, unit.x - origin.x);
    const drawWidth =
      this.mapCanvas.width * FOG_CELL_SIZE * scale;
    const drawHeight =
      this.mapCanvas.height * FOG_CELL_SIZE * scale;

    ctx.save();
    ctx.drawImage(this.mapCanvas, origin.x, origin.y, drawWidth, drawHeight);
    ctx.restore();

    // Faint tile lattice at deep zoom levels for a tactile cartographic feel.
    const lattice = FOG_CELL_SIZE * scale;
    if (lattice >= 16) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 197, 255, 0.10)';
      ctx.lineWidth = 1;
      const startX = origin.x + Math.floor((0 - origin.x) / lattice) * lattice;
      const startY = origin.y + Math.floor((0 - origin.y) / lattice) * lattice;
      for (let x = startX; x <= origin.x + drawWidth; x += lattice) {
        if (x < 0 || x > width) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, Math.max(0, origin.y));
        ctx.lineTo(
          Math.round(x) + 0.5,
          Math.min(height, origin.y + drawHeight),
        );
        ctx.stroke();
      }
      for (let y = startY; y <= origin.y + drawHeight; y += lattice) {
        if (y < 0 || y > height) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(Math.max(0, origin.x), Math.round(y) + 0.5);
        ctx.lineTo(
          Math.min(width, origin.x + drawWidth),
          Math.round(y) + 0.5,
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(125, 170, 235, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(origin.x) + 0.5,
      Math.round(origin.y) + 0.5,
      Math.round(drawWidth),
      Math.round(drawHeight),
    );
    ctx.restore();
  }

  private drawMarkers(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    viewport: WorldMapViewport,
    width: number,
    height: number,
    time: number,
  ): void {
    const world = state.world;
    const markers = collectMapMarkers(state);
    const pulse = 0.5 + 0.5 * Math.sin(time / 320);
    for (const marker of markers) {
      const point = worldTileToMapScreen(
        viewport,
        world,
        width,
        height,
        marker.tx,
        marker.ty,
      );
      if (
        point.x < -40 ||
        point.y < -40 ||
        point.x > width + 40 ||
        point.y > height + 40
      ) {
        continue;
      }
      switch (marker.kind) {
        case 'player':
          this.drawPlayerMarker(ctx, point.x, point.y, pulse);
          break;
        case 'npc':
          this.drawNpcMarker(ctx, point.x, point.y, marker, viewport.zoom);
          break;
        case 'boss':
          this.drawBossMarker(ctx, point.x, point.y, marker, pulse);
          break;
        case 'pylon':
          this.drawPylonMarker(ctx, point.x, point.y, marker, time);
          break;
        case 'landmark':
          this.drawLandmarkMarker(ctx, point.x, point.y, marker, pulse);
          break;
        default:
          break;
      }
    }
  }

  private drawPlayerMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    pulse: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = 'rgba(255, 255, 255, 0.95)';
    ctx.shadowBlur = 10 + pulse * 8;

    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.28 + pulse * 0.34})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(3.4, -5);
    ctx.lineTo(-3.4, -5);
    ctx.closePath();
    ctx.fillStyle = '#fde68a';
    ctx.fill();
    ctx.restore();
  }

  private drawNpcMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    marker: WorldMapMarker,
    zoom: number,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = marker.color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(3, 7, 15, 0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (zoom >= 2.2) {
      this.drawLabel(ctx, x, y, marker.label, marker.color, 'right');
    }
    ctx.restore();
  }

  private drawBossMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    marker: WorldMapMarker,
    pulse: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
    ctx.shadowBlur = 8 + pulse * 7;

    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 9);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, -1.5, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(-2.2, -2.4, 1.5, 1.8);
    ctx.fillRect(0.7, -2.4, 1.5, 1.8);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-2.2, 2.4, 4.4, 1.7);
    ctx.restore();

    this.drawLabel(ctx, x, y, marker.label, '#fca5a5', 'above');
  }

  private drawPylonMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    marker: WorldMapMarker,
    time: number,
  ): void {
    const flicker = 0.62 + 0.38 * Math.sin(time / 190 + marker.tx);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.shadowColor = marker.color;
    ctx.shadowBlur = 8 + flicker * 8;
    ctx.fillStyle = marker.color;
    ctx.globalAlpha = 0.6 + flicker * 0.4;
    ctx.fillRect(-4.2, -4.2, 8.4, 8.4);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = marker.accent ?? '#ecfeff';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(-4.2, -4.2, 8.4, 8.4);
    ctx.restore();

    this.drawLabel(ctx, x, y, marker.label, marker.accent ?? marker.color, 'below');
  }

  private drawLandmarkMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    marker: WorldMapMarker,
    pulse: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = marker.color;
    ctx.shadowBlur = 7;
    ctx.strokeStyle = marker.color;
    ctx.fillStyle = marker.color;
    ctx.lineWidth = 1.4;

    if (marker.id === 'landmark-jungle-temple') {
      // Amber pyramid.
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(9, 7);
      ctx.lineTo(-9, 7);
      ctx.closePath();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(0, -3);
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.9)';
      ctx.stroke();
    } else if (marker.id === 'landmark-aether') {
      // Shimmering double-ring star.
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = '#f5d0fe';
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (marker.id === 'landmark-dungeon') {
      // Battlemented keep.
      ctx.fillStyle = 'rgba(100, 116, 139, 0.9)';
      ctx.fillRect(-7, -3, 14, 10);
      ctx.fillRect(-7, -8, 4, 5);
      ctx.fillRect(-2, -8, 4, 5);
      ctx.fillRect(3, -8, 4, 5);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(-7, -3, 14, 10);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-2, 1, 4, 6);
    } else if (
      marker.id === 'landmark-west-ocean' ||
      marker.id === 'landmark-east-ocean'
    ) {
      // Twin wave crests.
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.7;
      for (let wave = 0; wave < 2; wave += 1) {
        const offsetY = wave * 4 - 2;
        ctx.beginPath();
        ctx.moveTo(-9, offsetY + 2);
        ctx.quadraticCurveTo(-4.5, offsetY - 4, 0, offsetY + 2);
        ctx.quadraticCurveTo(4.5, offsetY + 8, 9, offsetY + 2);
        ctx.stroke();
      }
    } else if (marker.id.startsWith('landmark-sky-shrine')) {
      // Golden sky shrine roof.
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(9, -1);
      ctx.lineTo(-9, -1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.9)';
      ctx.fill();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.fillRect(-5, -1, 10, 7);
      ctx.strokeStyle = '#fef9c3';
      ctx.strokeRect(-5, -1, 10, 7);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-1.5, 1, 3, 5);
    } else {
      // Spawn / default: a four-pointed compass star.
      const radius = 6 + pulse * 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -radius - 2);
      ctx.lineTo(2.4, -2.4);
      ctx.lineTo(radius + 2, 0);
      ctx.lineTo(2.4, 2.4);
      ctx.lineTo(0, radius + 2);
      ctx.lineTo(-2.4, 2.4);
      ctx.lineTo(-radius - 2, 0);
      ctx.lineTo(-2.4, -2.4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();

    this.drawLabel(ctx, x, y, marker.label, marker.accent ?? marker.color, 'below');
  }

  private drawLabel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    color: string,
    placement: 'above' | 'below' | 'right',
  ): void {
    ctx.save();
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const paddingX = 4;
    const labelHeight = 14;
    const textWidth = ctx.measureText(text).width;
    const boxWidth = textWidth + paddingX * 2;
    let boxX: number;
    let boxY: number;
    if (placement === 'above') {
      boxX = x - boxWidth / 2;
      boxY = y - 12 - labelHeight;
    } else if (placement === 'below') {
      boxX = x - boxWidth / 2;
      boxY = y + 11;
    } else {
      boxX = x + 8;
      boxY = y - labelHeight / 2;
    }

    ctx.fillStyle = 'rgba(3, 7, 15, 0.84)';
    ctx.fillRect(boxX, boxY, boxWidth, labelHeight);
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(boxX) + 0.5,
      Math.round(boxY) + 0.5,
      Math.round(boxWidth),
      labelHeight,
    );
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.fillText(text, boxX + paddingX, boxY + labelHeight / 2 + 0.5);
    ctx.restore();
  }

  private nudgeZoom(factor: number): void {
    const state = this.state;
    if (!state) {
      return;
    }
    const viewport = this.ensureViewport(state.world);
    const width = Math.max(1, this.canvas.width);
    const height = Math.max(1, this.canvas.height);
    this.viewport = zoomMapViewportAt(
      viewport,
      state.world,
      width,
      height,
      width / 2,
      height / 2,
      factor,
    );
    if (this.pointerX >= 0) {
      this.updateHoverInfo(this.pointerX, this.pointerY);
    }
  }

  private locatePlayer(): void {
    const state = this.state;
    if (!state) {
      return;
    }
    const world = state.world;
    const player = state.player;
    const tx = clamp(
      Math.floor((player.x + player.width / 2) / 16),
      0,
      Math.max(0, world.width - 1),
    );
    const ty = clamp(
      Math.floor((player.y + player.height / 2) / 16),
      0,
      Math.max(0, world.height - 1),
    );
    const currentZoom = this.viewport?.zoom ?? MAP_MIN_ZOOM;
    this.viewport = createDefaultMapViewport(
      world,
      tx,
      ty,
      Math.max(2.2, currentZoom),
    );
  }

  private resetView(): void {
    const state = this.state;
    if (!state) {
      return;
    }
    this.viewport = createDefaultMapViewport(
      state.world,
      state.world.width / 2,
      state.world.height / 2,
      MAP_MIN_ZOOM,
    );
  }

  private requestClose(): void {
    this.setOpen(false);
    this.actions.onClose();
  }

  private updateHoverInfo(screenX: number, screenY: number): void {
    const state = this.state;
    if (!state || !this.open) {
      return;
    }
    const world = state.world;
    const viewport = this.ensureViewport(world);
    const width = Math.max(1, this.canvas.width);
    const height = Math.max(1, this.canvas.height);
    const tile = mapScreenToWorldTile(
      viewport,
      world,
      width,
      height,
      screenX,
      screenY,
    );
    const tx = Math.floor(tile.tx);
    const ty = Math.floor(tile.ty);
    if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
      this.hideHover();
      return;
    }

    const explored = isTileExplored(world, tx, ty);
    const biome = explored
      ? getBiomeLabel(getBiomeAtTile(world, tx, ty))
      : '未知迷雾';
    const marker = this.findMarkerAt(screenX, screenY);

    this.hoverCoord.textContent = `世界坐标 (${tx}, ${ty})`;
    this.hoverStatus.textContent = biome;
    this.hoverStatus.classList.toggle('is-unknown', !explored);
    if (marker) {
      this.hoverMark.hidden = false;
      this.hoverMark.textContent =
        marker.kind === 'pylon'
          ? `${marker.label} · 点击传送`
          : marker.label;
    } else {
      this.hoverMark.hidden = true;
      this.hoverMark.textContent = '';
    }

    this.hover.hidden = false;
    const wrapWidth = this.canvasWrap.clientWidth;
    const wrapHeight = this.canvasWrap.clientHeight;
    const hoverWidth = this.hover.offsetWidth;
    const hoverHeight = this.hover.offsetHeight;
    const left = clamp(screenX + 16, 8, Math.max(8, wrapWidth - hoverWidth - 8));
    const top = clamp(screenY + 16, 8, Math.max(8, wrapHeight - hoverHeight - 8));
    this.hover.style.left = `${left}px`;
    this.hover.style.top = `${top}px`;
  }

  private hideHover(): void {
    this.hover.hidden = true;
  }

  private findMarkerAt(
    screenX: number,
    screenY: number,
  ): WorldMapMarker | null {
    return this.nearestMarker(screenX, screenY);
  }

  private nearestMarker(
    screenX: number,
    screenY: number,
    kind?: WorldMapMarkerKind,
  ): WorldMapMarker | null {
    const state = this.state;
    if (!state) {
      return null;
    }
    const viewport = this.ensureViewport(state.world);
    const width = Math.max(1, this.canvas.width);
    const height = Math.max(1, this.canvas.height);
    const markers = collectMapMarkers(state);
    let best: WorldMapMarker | null = null;
    let bestDistance = 18 * 18;
    for (const marker of markers) {
      if (kind !== undefined && marker.kind !== kind) {
        continue;
      }
      const point = worldTileToMapScreen(
        viewport,
        state.world,
        width,
        height,
        marker.tx,
        marker.ty,
      );
      const dx = point.x - screenX;
      const dy = point.y - screenY;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = marker;
      }
    }
    return best;
  }

  private handleMapClick(screenX: number, screenY: number): void {
    const state = this.state;
    const teleportPylon = this.actions.onTeleportPylon;
    if (!state || teleportPylon === undefined) {
      return;
    }
    const marker = this.nearestMarker(screenX, screenY, 'pylon');
    const biome = marker?.pylonBiome;
    if (biome === undefined) {
      return;
    }
    teleportPylon(biome);
    this.requestClose();
  }

  private endDrag(): void {
    this.dragging = false;
    this.canvas.classList.remove('is-dragging');
  }

  private canvasPoint(event: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this.open || event.button !== 0) {
      return;
    }
    this.dragging = true;
    this.dragMoved = false;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.canvas.classList.add('is-dragging');
    this.canvas.setPointerCapture(event.pointerId);
    this.hideHover();
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.open) {
      return;
    }
    const point = this.canvasPoint(event);
    this.pointerX = point.x;
    this.pointerY = point.y;
    const state = this.state;
    if (!state) {
      return;
    }
    if (this.dragging) {
      const deltaX = event.clientX - this.lastPointerX;
      const deltaY = event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      if (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1) {
        this.dragMoved = true;
      }
      const viewport = this.ensureViewport(state.world);
      this.viewport = panMapViewport(
        viewport,
        state.world,
        Math.max(1, this.canvas.width),
        Math.max(1, this.canvas.height),
        deltaX,
        deltaY,
      );
      return;
    }
    this.updateHoverInfo(point.x, point.y);
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (!this.dragging) {
      return;
    }
    const point = this.canvasPoint(event);
    const wasDrag = this.dragMoved;
    const cancelled = event.type === 'pointercancel';
    this.endDrag();
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    if (!wasDrag && !cancelled) {
      this.handleMapClick(point.x, point.y);
    }
  };

  private readonly handlePointerLeave = (): void => {
    if (!this.dragging) {
      this.pointerX = -1;
      this.pointerY = -1;
      this.hideHover();
    }
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    const state = this.state;
    if (!this.open || !state) {
      return;
    }
    event.preventDefault();
    const point = this.canvasPointFromWheel(event);
    const viewport = this.ensureViewport(state.world);
    const factor = Math.exp(-event.deltaY * 0.0015);
    this.viewport = zoomMapViewportAt(
      viewport,
      state.world,
      Math.max(1, this.canvas.width),
      Math.max(1, this.canvas.height),
      point.x,
      point.y,
      factor,
    );
    this.pointerX = point.x;
    this.pointerY = point.y;
    this.updateHoverInfo(point.x, point.y);
  };

  private canvasPointFromWheel(
    event: WheelEvent,
  ): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private readonly handleContextMenu = (event: MouseEvent): void => {
    if (this.open) {
      event.preventDefault();
    }
  };
}
