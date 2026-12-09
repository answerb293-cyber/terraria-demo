import { TILE_SIZE } from '../constants';
import type { BiomeId, GameState, WeatherKind, WeatherState } from '../types';

const WEATHER_LABELS: Record<WeatherKind, string> = {
  clear: '晴朗',
  rain: '暴雨',
  blizzard: '暴风雪',
  sandstorm: '沙尘暴',
};

const NEXT_WEATHER: Record<WeatherKind, WeatherKind> = {
  clear: 'rain',
  rain: 'blizzard',
  blizzard: 'sandstorm',
  sandstorm: 'clear',
};

/** Deterministic 0..1 hash. Keeps every visual particle stateless and allocation-free. */
function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function wrap(value: number, span: number): number {
  return ((value % span) + span) % span;
}

function baseWindFor(kind: WeatherKind): number {
  switch (kind) {
    case 'rain':
      return -0.35;
    case 'blizzard':
      return -0.78;
    case 'sandstorm':
      return 0.92;
    default:
      return 0.15;
  }
}

export function createInitialWeather(): WeatherState {
  return {
    kind: 'clear',
    intensity: 0,
    windSpeed: 0.15,
    timer: 0,
    nextChangeTimer: 75,
    lightningFlash: 0,
  };
}

export function getWeatherLabel(kind: WeatherKind): string {
  return WEATHER_LABELS[kind];
}

export function getEffectiveWeather(
  weather: WeatherState | undefined,
  biome: BiomeId,
  underground: boolean,
): WeatherKind {
  if (!weather || weather.kind === 'clear' || underground) return 'clear';
  if (biome === 'underworld' || biome === 'dungeon') return 'clear';

  switch (weather.kind) {
    case 'rain':
      if (biome === 'snow') return 'blizzard';
      if (biome === 'desert') return 'sandstorm';
      return 'rain';
    case 'blizzard':
      return 'blizzard';
    case 'sandstorm':
      return 'sandstorm';
    default:
      return 'clear';
  }
}

export function cycleWeather(state: GameState): WeatherKind {
  if (!state.weather) state.weather = createInitialWeather();

  const weather = state.weather;
  const next = NEXT_WEATHER[weather.kind];
  weather.kind = next;
  weather.nextChangeTimer = 95;
  weather.intensity = next === 'clear' ? 0 : 0.85;
  weather.windSpeed =
    next === 'sandstorm' ? 0.92 : next === 'blizzard' ? -0.78 : next === 'rain' ? -0.35 : 0.15;
  weather.lightningFlash = 0;

  return next;
}

export function updateWeather(
  state: GameState,
  dt: number,
  callbacks?: { onStatusMessage?: (msg: string) => void },
): void {
  if (!state.weather) state.weather = createInitialWeather();

  const weather = state.weather;
  weather.timer += dt;
  weather.nextChangeTimer -= dt;
  weather.lightningFlash = Math.max(0, weather.lightningFlash - dt * 2.8);

  // Ease intensity toward the current kind's target instead of snapping.
  const targetIntensity = weather.kind === 'clear' ? 0 : 1;
  const intensityStep = Math.min(1, dt * 0.9);
  weather.intensity += (targetIntensity - weather.intensity) * intensityStep;
  weather.intensity = Math.max(0, Math.min(1, weather.intensity));

  // Gentle multi-frequency sine gusting around a per-kind prevailing wind.
  const baseWind = baseWindFor(weather.kind);
  const gust =
    Math.sin(weather.timer * 1.35) * 0.07 + Math.sin(weather.timer * 0.47 + 1.7) * 0.05;
  const gustScale = weather.kind === 'clear' ? 0.45 : 1;
  const windTarget = Math.max(-1, Math.min(1, baseWind + gust * gustScale));
  const windStep = Math.min(1, dt * 1.6);
  weather.windSpeed += (windTarget - weather.windSpeed) * windStep;
  weather.windSpeed = Math.max(-1, Math.min(1, weather.windSpeed));

  // Rare, deterministic atmospheric lightning during heavy rain.
  if (
    weather.kind === 'rain' &&
    weather.intensity > 0.6 &&
    weather.lightningFlash <= 0.01 &&
    hash01(weather.timer * 1.73 + 4.2) > 0.992
  ) {
    weather.lightningFlash = 0.75;
  }

  if (weather.nextChangeTimer <= 0) {
    const previous = weather.kind;
    const next: WeatherKind = previous === 'clear' ? 'rain' : 'clear';
    weather.kind = next;
    weather.nextChangeTimer = next === 'rain' ? 85 : 100;
    weather.lightningFlash = 0;

    if (callbacks?.onStatusMessage) {
      let message: string;
      if (next === 'rain') {
        message = '乌云翻涌，暴雨倾盆而下…';
      } else if (previous === 'blizzard') {
        message = '暴风雪渐渐平息，天空重新放晴。';
      } else if (previous === 'sandstorm') {
        message = '漫天沙尘缓缓散去，荒野恢复宁静。';
      } else {
        message = '雨过天晴，阳光重新洒满大地。';
      }
      callbacks.onStatusMessage(message);
    }
  }
}

export function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  biome: BiomeId,
  viewWidth: number,
  viewHeight: number,
  now: number,
): void {
  const world = state.world;
  const player = state.player;
  const playerTx = Math.floor((player.x + player.width * 0.5) / TILE_SIZE);
  const clampedTx = Math.max(0, Math.min(world.width - 1, playerTx));
  const surfaceY = world.surfaceHeights[clampedTx] ?? Math.floor(world.height * 0.4);
  const playerTy = player.y / TILE_SIZE;
  const underground = playerTy > surfaceY + 8;

  const effective = getEffectiveWeather(state.weather, biome, underground);
  const weather = state.weather;
  if (effective === 'clear' || !weather || weather.intensity <= 0.02) return;

  const intensity = Math.max(0, Math.min(1, weather.intensity));
  const wind = Math.max(-1, Math.min(1, weather.windSpeed));
  const t = now * 0.001;
  const cx = viewWidth * 0.5;
  const cy = viewHeight * 0.5;

  ctx.save();

  if (effective === 'rain') {
    // Cool slate-blue atmospheric wash.
    const wash = ctx.createLinearGradient(0, 0, 0, viewHeight);
    wash.addColorStop(0, 'rgba(22, 42, 72, 0.62)');
    wash.addColorStop(0.55, 'rgba(38, 64, 96, 0.34)');
    wash.addColorStop(1, 'rgba(14, 26, 46, 0.56)');
    ctx.globalAlpha = 0.62 * intensity;
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    // ~95 slanted high-speed translucent cyan-white rain streaks.
    const spanX = viewWidth + 180;
    const spanY = viewHeight + 120;
    ctx.lineCap = 'round';
    for (let i = 0; i < 95; i += 1) {
      const layer = hash01(i * 3.719 + 2.3);
      const speed = 640 + layer * 640;
      const y = wrap(hash01(i * 78.233 + 9.7) * spanY + t * speed, spanY) - 60;
      const drift = wind * (150 + layer * 90) * t + wind * (y + 60) * 0.42;
      const x = wrap(hash01(i * 12.9898 + 4.1) * spanX + drift, spanX) - 90;
      const length = 14 + hash01(i * 4.7 + 1.9) * 24;
      const slant = wind * 30;

      ctx.globalAlpha = (0.2 + hash01(i * 9.1 + 0.7) * 0.42) * intensity;
      ctx.lineWidth = 1 + hash01(i * 5.3 + 6.1) * 1.3;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(214, 242, 255, 0.95)' : 'rgba(154, 208, 244, 0.9)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + slant, y + length);
      ctx.stroke();
    }

    // Bottom mist haze where rain meets the ground.
    const mist = ctx.createLinearGradient(0, viewHeight * 0.62, 0, viewHeight);
    mist.addColorStop(0, 'rgba(166, 198, 224, 0)');
    mist.addColorStop(0.6, 'rgba(176, 208, 232, 0.22)');
    mist.addColorStop(1, 'rgba(184, 214, 236, 0.55)');
    ctx.globalAlpha = 0.6 * intensity;
    ctx.fillStyle = mist;
    ctx.fillRect(0, viewHeight * 0.62, viewWidth, viewHeight * 0.38);

    // Bright white-blue sky pulse during lightning.
    if (weather.lightningFlash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = ctx.createRadialGradient(cx, -viewHeight * 0.15, 0, cx, -viewHeight * 0.15, viewHeight * 1.1);
      pulse.addColorStop(0, 'rgba(240, 250, 255, 0.98)');
      pulse.addColorStop(0.35, 'rgba(176, 220, 255, 0.55)');
      pulse.addColorStop(0.72, 'rgba(128, 178, 244, 0.2)');
      pulse.addColorStop(1, 'rgba(110, 160, 240, 0)');
      ctx.globalAlpha = Math.min(1, weather.lightningFlash) * intensity;
      ctx.fillStyle = pulse;
      ctx.fillRect(0, 0, viewWidth, viewHeight);
      ctx.restore();
    }
  } else if (effective === 'blizzard') {
    // Cold arctic wash.
    const wash = ctx.createLinearGradient(0, 0, 0, viewHeight);
    wash.addColorStop(0, 'rgba(178, 214, 240, 0.36)');
    wash.addColorStop(0.55, 'rgba(206, 232, 250, 0.26)');
    wash.addColorStop(1, 'rgba(160, 200, 232, 0.42)');
    ctx.globalAlpha = 0.85 * intensity;
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    // Crisp arctic frost edge vignette.
    const frost = ctx.createRadialGradient(
      cx,
      cy,
      Math.min(viewWidth, viewHeight) * 0.24,
      cx,
      cy,
      Math.max(viewWidth, viewHeight) * 0.74,
    );
    frost.addColorStop(0, 'rgba(214, 242, 255, 0)');
    frost.addColorStop(0.62, 'rgba(202, 236, 255, 0.16)');
    frost.addColorStop(0.86, 'rgba(220, 244, 255, 0.38)');
    frost.addColorStop(1, 'rgba(234, 250, 255, 0.72)');
    ctx.globalAlpha = 0.92 * intensity;
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    // ~110 swirling layered snowflakes: varying sizes, speeds and opacities.
    const spanX = viewWidth + 160;
    const spanY = viewHeight + 100;
    for (let i = 0; i < 110; i += 1) {
      const layer = hash01(i * 3.31 + 0.6);
      const size = 0.9 + layer * 3.3;
      const speed = 90 + layer * 210;
      const swirl = Math.sin(t * (0.9 + layer * 1.4) + i * 1.7) * (10 + layer * 26);
      const x =
        wrap(
          hash01(i * 19.19 + 7.7) * spanX + wind * (120 + layer * 150) * t + t * 26 + swirl,
          spanX,
        ) - 80;
      const y = wrap(hash01(i * 53.7 + 2.1) * spanY + t * speed, spanY) - 50;

      ctx.globalAlpha = (0.24 + layer * 0.62) * intensity;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(244, 252, 255, 0.96)' : 'rgba(190, 226, 250, 0.9)';
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Icy horizontal snow-squall streaks blowing diagonally with the wind.
    ctx.lineCap = 'round';
    for (let i = 0; i < 30; i += 1) {
      const layer = hash01(i * 11.13 + 3.4);
      const speed = 260 + layer * 300;
      const y =
        wrap(hash01(i * 41.7 + 8.2) * viewHeight + t * speed * 0.12, viewHeight) +
        Math.sin(t * 1.6 + i) * 8;
      const x = wrap(hash01(i * 29.3 + 1.8) * spanX + wind * (240 + layer * 260) * t, spanX) - 80;
      const length = 42 + layer * 88;

      ctx.globalAlpha = (0.1 + layer * 0.26) * intensity;
      ctx.lineWidth = 0.8 + layer * 1.4;
      ctx.strokeStyle = 'rgba(226, 248, 255, 0.92)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (wind >= 0 ? length : -length), y + length * 0.1 + 2);
      ctx.stroke();
    }
  } else if (effective === 'sandstorm') {
    // Warm golden-amber desert dust veil.
    const veil = ctx.createLinearGradient(0, 0, viewWidth, viewHeight);
    veil.addColorStop(0, 'rgba(148, 94, 30, 0.52)');
    veil.addColorStop(0.45, 'rgba(196, 132, 44, 0.34)');
    veil.addColorStop(1, 'rgba(116, 70, 20, 0.58)');
    ctx.globalAlpha = 0.78 * intensity;
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    // ~105 fast horizontal/diagonal golden sand streaks.
    const spanX = viewWidth + 200;
    const spanY = viewHeight + 80;
    const dir = wind >= 0 ? 1 : -1;
    ctx.lineCap = 'round';
    for (let i = 0; i < 105; i += 1) {
      const layer = hash01(i * 7.71 + 1.2);
      const speed = 380 + layer * 640;
      const y =
        hash01(i * 13.37 + 5.5) * spanY +
        Math.sin(t * 0.8 + i * 0.9) * (14 + layer * 22);
      const x = wrap(hash01(i * 31.7 + 9.1) * spanX + t * speed * dir, spanX) - 100;
      const length = 28 + layer * 82;
      const slant = 0.1 + layer * 0.24;

      ctx.globalAlpha = (0.13 + layer * 0.4) * intensity;
      ctx.lineWidth = 0.9 + layer * 1.9;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(248, 210, 126, 0.92)' : 'rgba(214, 166, 78, 0.86)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length * dir, y + length * slant * dir);
      ctx.stroke();
    }

    // Swirling ochre dust motes riding over the veil.
    const moteSpanX = viewWidth + 120;
    const moteSpanY = viewHeight + 60;
    for (let i = 0; i < 58; i += 1) {
      const layer = hash01(i * 5.57 + 3.9);
      const speed = 130 + layer * 260;
      const swirl = Math.sin(t * (1.1 + layer) + i * 1.3) * (18 + layer * 34);
      const x =
        wrap(hash01(i * 23.9 + 2.4) * moteSpanX + t * speed * dir + swirl, moteSpanX) - 60;
      const y =
        wrap(hash01(i * 61.3 + 7.1) * moteSpanY + t * (40 + layer * 90), moteSpanY) - 30;
      const radius = 0.7 + layer * 2.1;

      ctx.globalAlpha = (0.18 + layer * 0.42) * intensity;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 226, 158, 0.9)' : 'rgba(198, 144, 62, 0.82)';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
