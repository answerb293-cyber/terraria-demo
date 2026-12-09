/**
 * Centralized live-tunable lighting & post-processing settings store.
 *
 * This module is DOM-independent at import time: every localStorage access is
 * guarded so Node/Vitest environments work without any storage available.
 */

export interface GraphicsSettings {
  // 1. Main Key Light & Cool Ambient Contrast
  sunWarmth: number; // 0..1 (default 0.72)
  shadowCoolness: number; // 0..1 (default 0.78)
  keyLightIntensity: number; // 0.6..1.4 (default 1.08)
  ambientShadowFloor: number; // 0.06..0.34 (default 0.15)
  // 2. Ambient Occlusion (2.5D Wall AO + Entity Grounding Contact Shadows)
  aoEnabled: boolean; // default true
  aoStrength: number; // 0..1.5 (default 1.05)
  // 3. Post-Processing: Bloom & ACES Tone Mapping
  bloomEnabled: boolean; // default true
  bloomIntensity: number; // 0..1.6 (default 0.78)
  bloomThreshold: number; // 0.3..0.95 (default 0.62)
  acesEnabled: boolean; // default true
  acesExposure: number; // 0.7..1.4 (default 1.05)
  acesContrast: number; // 0.8..1.35 (default 1.08)
  acesSaturation: number; // 0.75..1.35 (default 1.08)
  // 4. Atmospheric Height Fog
  fogEnabled: boolean; // default true
  fogDensity: number; // 0..1.5 (default 0.72)
  fogHeight: number; // 0.15..0.75 (default 0.42)
  // 5. Material Micro-Details & Living World Dynamics (v2.2.0)
  materialDetailEnabled: boolean; // default true
  specularGlintStrength: number; // 0..1.5 (default 0.85)
  foliageSwayStrength: number; // 0..1.5 (default 1.0)
  ambientLifeDensity: number; // 0..1.5 (default 1.0)
  // 6. Procedural Surface Noise, Roughness & Character Rim Light (v2.3.0)
  surfaceNoiseStrength: number; // 0..1.5 (default 0.90)
  roughnessVariation: number; // 0..1.5 (default 0.95)
  rimLightEnabled: boolean; // default true
  rimLightStrength: number; // 0..1.5 (default 0.88)
  // 7. 16-bit Terraria Character Pixel Shader (v2.5.0)
  pixelCharacterShaderEnabled: boolean; // default true
  characterColorBands: number; // 2..8 integer bands (default 4)
  characterOutlineEnabled: boolean; // default true (1px cool-dark outline)
  characterAmbientTintStrength: number; // 0..1.5 (default 0.78)
}

export type GraphicsPresetId =
  | 'terraria_classic'
  | 'cinematic_contrast'
  | 'soft_retro'
  | 'vivid_bloom';

interface GraphicsPreset {
  readonly label: string;
  readonly values: Readonly<GraphicsSettings>;
}

export interface GraphicsDebugHandle {
  readonly get: typeof getGraphicsSettings;
  readonly set: typeof updateGraphicsSettings;
  readonly preset: typeof applyGraphicsPreset;
  readonly reset: typeof resetGraphicsSettings;
  readonly presets: typeof GRAPHICS_PRESETS;
}

export const DEFAULT_GRAPHICS_SETTINGS: Readonly<GraphicsSettings> = Object.freeze({
  sunWarmth: 0.72,
  shadowCoolness: 0.78,
  keyLightIntensity: 1.08,
  ambientShadowFloor: 0.15,
  aoEnabled: true,
  aoStrength: 1.05,
  bloomEnabled: true,
  bloomIntensity: 0.78,
  bloomThreshold: 0.62,
  acesEnabled: true,
  acesExposure: 1.05,
  acesContrast: 1.08,
  acesSaturation: 1.08,
  fogEnabled: true,
  fogDensity: 0.72,
  fogHeight: 0.42,
  materialDetailEnabled: true,
  specularGlintStrength: 0.85,
  foliageSwayStrength: 1.0,
  ambientLifeDensity: 1.0,
  surfaceNoiseStrength: 0.9,
  roughnessVariation: 0.95,
  rimLightEnabled: true,
  rimLightStrength: 0.88,
  pixelCharacterShaderEnabled: true,
  characterColorBands: 4,
  characterOutlineEnabled: true,
  characterAmbientTintStrength: 0.78,
});

const STORAGE_KEY = 'terraria_demo_graphics_v1';

function num(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Merges an arbitrary partial over the defaults and strictly clamps every
 * field. Non-finite / missing numeric values fall back to their defaults.
 */
export function clampGraphicsSettings(input: Partial<GraphicsSettings>): GraphicsSettings {
  const base = DEFAULT_GRAPHICS_SETTINGS;
  return {
    sunWarmth: num(input.sunWarmth, 0, 1, base.sunWarmth),
    shadowCoolness: num(input.shadowCoolness, 0, 1, base.shadowCoolness),
    keyLightIntensity: num(input.keyLightIntensity, 0.6, 1.4, base.keyLightIntensity),
    ambientShadowFloor: num(input.ambientShadowFloor, 0.06, 0.34, base.ambientShadowFloor),
    aoEnabled: bool(input.aoEnabled, base.aoEnabled),
    aoStrength: num(input.aoStrength, 0, 1.5, base.aoStrength),
    bloomEnabled: bool(input.bloomEnabled, base.bloomEnabled),
    bloomIntensity: num(input.bloomIntensity, 0, 1.6, base.bloomIntensity),
    bloomThreshold: num(input.bloomThreshold, 0.3, 0.95, base.bloomThreshold),
    acesEnabled: bool(input.acesEnabled, base.acesEnabled),
    acesExposure: num(input.acesExposure, 0.7, 1.4, base.acesExposure),
    acesContrast: num(input.acesContrast, 0.8, 1.35, base.acesContrast),
    acesSaturation: num(input.acesSaturation, 0.75, 1.35, base.acesSaturation),
    fogEnabled: bool(input.fogEnabled, base.fogEnabled),
    fogDensity: num(input.fogDensity, 0, 1.5, base.fogDensity),
    fogHeight: num(input.fogHeight, 0.15, 0.75, base.fogHeight),
    materialDetailEnabled: bool(input.materialDetailEnabled, base.materialDetailEnabled),
    specularGlintStrength: num(
      input.specularGlintStrength,
      0,
      1.5,
      base.specularGlintStrength,
    ),
    foliageSwayStrength: num(input.foliageSwayStrength, 0, 1.5, base.foliageSwayStrength),
    ambientLifeDensity: num(input.ambientLifeDensity, 0, 1.5, base.ambientLifeDensity),
    surfaceNoiseStrength: num(input.surfaceNoiseStrength, 0, 1.5, base.surfaceNoiseStrength),
    roughnessVariation: num(input.roughnessVariation, 0, 1.5, base.roughnessVariation),
    rimLightEnabled: bool(input.rimLightEnabled, base.rimLightEnabled),
    rimLightStrength: num(input.rimLightStrength, 0, 1.5, base.rimLightStrength),
    pixelCharacterShaderEnabled: bool(
      input.pixelCharacterShaderEnabled,
      base.pixelCharacterShaderEnabled,
    ),
    characterColorBands: Math.round(
      num(input.characterColorBands, 2, 8, base.characterColorBands),
    ),
    characterOutlineEnabled: bool(input.characterOutlineEnabled, base.characterOutlineEnabled),
    characterAmbientTintStrength: num(
      input.characterAmbientTintStrength,
      0,
      1.5,
      base.characterAmbientTintStrength,
    ),
  };
}

function createPreset(label: string, overrides: Partial<GraphicsSettings>): GraphicsPreset {
  return Object.freeze({
    label,
    values: Object.freeze(clampGraphicsSettings(overrides)),
  });
}

export const GRAPHICS_PRESETS: Record<GraphicsPresetId, GraphicsPreset> = Object.freeze({
  terraria_classic: Object.freeze({
    label: '泰拉暖阳',
    values: DEFAULT_GRAPHICS_SETTINGS,
  }),
  cinematic_contrast: createPreset('电影冷暖', {
    sunWarmth: 0.9,
    shadowCoolness: 0.94,
    keyLightIntensity: 1.16,
    ambientShadowFloor: 0.12,
    aoStrength: 1.25,
    bloomIntensity: 0.85,
    acesContrast: 1.16,
    acesSaturation: 1.12,
    fogDensity: 0.9,
    materialDetailEnabled: true,
    specularGlintStrength: 1.05,
    foliageSwayStrength: 1.15,
    ambientLifeDensity: 1.1,
    surfaceNoiseStrength: 1.08,
    roughnessVariation: 1.15,
    rimLightEnabled: true,
    rimLightStrength: 1.05,
    pixelCharacterShaderEnabled: true,
    characterColorBands: 4,
    characterOutlineEnabled: true,
    characterAmbientTintStrength: 0.92,
  }),
  soft_retro: createPreset('柔和复古', {
    sunWarmth: 0.48,
    shadowCoolness: 0.55,
    keyLightIntensity: 1.0,
    ambientShadowFloor: 0.2,
    aoStrength: 0.82,
    bloomIntensity: 0.45,
    acesContrast: 1.02,
    acesSaturation: 0.98,
    fogDensity: 0.48,
    materialDetailEnabled: true,
    specularGlintStrength: 0.5,
    foliageSwayStrength: 0.7,
    ambientLifeDensity: 0.65,
    surfaceNoiseStrength: 0.62,
    roughnessVariation: 0.65,
    rimLightEnabled: true,
    rimLightStrength: 0.58,
    pixelCharacterShaderEnabled: true,
    characterColorBands: 5,
    characterOutlineEnabled: true,
    characterAmbientTintStrength: 0.58,
  }),
  vivid_bloom: createPreset('绚丽泛光', {
    sunWarmth: 0.82,
    shadowCoolness: 0.84,
    keyLightIntensity: 1.14,
    ambientShadowFloor: 0.14,
    aoStrength: 1.1,
    bloomIntensity: 1.25,
    bloomThreshold: 0.5,
    acesExposure: 1.08,
    acesSaturation: 1.18,
    fogDensity: 0.82,
    materialDetailEnabled: true,
    specularGlintStrength: 1.3,
    foliageSwayStrength: 1.1,
    ambientLifeDensity: 1.25,
    surfaceNoiseStrength: 0.96,
    roughnessVariation: 1.12,
    rimLightEnabled: true,
    rimLightStrength: 1.15,
    pixelCharacterShaderEnabled: true,
    characterColorBands: 4,
    characterOutlineEnabled: true,
    characterAmbientTintStrength: 0.88,
  }),
});

type GraphicsSettingsListener = (
  settings: Readonly<GraphicsSettings>,
  aoChanged: boolean,
) => void;

const listeners = new Set<GraphicsSettingsListener>();

function readPersistedPatch(): Partial<GraphicsSettings> {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return {};
    }
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null || raw.length === 0) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Partial<GraphicsSettings>;
  } catch {
    // Missing, disabled, or corrupted storage: start from defaults.
    return {};
  }
}

function persist(settings: Readonly<GraphicsSettings>): void {
  try {
    const storage = globalThis.localStorage;
    if (storage) {
      storage.setItem(STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Persistence is best effort (private mode / quota / SSR).
  }
}

let currentSettings: Readonly<GraphicsSettings> = Object.freeze(
  clampGraphicsSettings(readPersistedPatch()),
);

export function getGraphicsSettings(): Readonly<GraphicsSettings> {
  return currentSettings;
}

function commit(next: GraphicsSettings): Readonly<GraphicsSettings> {
  const aoChanged =
    next.aoEnabled !== currentSettings.aoEnabled ||
    next.aoStrength !== currentSettings.aoStrength ||
    next.materialDetailEnabled !== currentSettings.materialDetailEnabled ||
    next.surfaceNoiseStrength !== currentSettings.surfaceNoiseStrength ||
    next.roughnessVariation !== currentSettings.roughnessVariation;

  const snapshot: Readonly<GraphicsSettings> = Object.freeze({ ...next });
  currentSettings = snapshot;
  persist(snapshot);

  // Copy so listeners may subscribe/unsubscribe during notification.
  const pending = Array.from(listeners);
  for (const listener of pending) {
    try {
      listener(snapshot, aoChanged);
    } catch {
      // A faulty listener must not break the store or other listeners.
    }
  }

  return snapshot;
}

export function updateGraphicsSettings(
  patch: Partial<GraphicsSettings>,
): Readonly<GraphicsSettings> {
  return commit(clampGraphicsSettings({ ...currentSettings, ...patch }));
}

export function applyGraphicsPreset(presetId: GraphicsPresetId): Readonly<GraphicsSettings> {
  const preset: GraphicsPreset | undefined = GRAPHICS_PRESETS[presetId];
  if (!preset) {
    return currentSettings;
  }
  return commit(clampGraphicsSettings(preset.values));
}

export function resetGraphicsSettings(): Readonly<GraphicsSettings> {
  return commit(clampGraphicsSettings(DEFAULT_GRAPHICS_SETTINGS));
}

export function subscribeGraphicsSettings(listener: GraphicsSettingsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function exposeGraphicsDebugHandle(): void {
  if (typeof window === 'undefined') {
    return;
  }
  const target = window as Window & { __TERRARIA_GRAPHICS__?: GraphicsDebugHandle };
  target.__TERRARIA_GRAPHICS__ = {
    get: getGraphicsSettings,
    set: updateGraphicsSettings,
    preset: applyGraphicsPreset,
    reset: resetGraphicsSettings,
    presets: GRAPHICS_PRESETS,
  };
}
