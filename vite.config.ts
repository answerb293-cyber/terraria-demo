import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id: string): string | undefined {
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('/src/render/SpriteAtlas') ||
            normalized.includes('/src/render/TerrariaBossPixelArt') ||
            normalized.includes('/src/render/TerrariaHumanoidSprites') ||
            normalized.includes('/src/render/TerrariaMobPixelSprites') ||
            normalized.includes('/src/render/TerrariaUnifiedPixelAssets') ||
            normalized.includes('/src/render/PixelArtSpriteEngine')
          ) {
            return 'chunk-pixel-art';
          }
          if (normalized.includes('/src/world/')) {
            return 'chunk-worldgen';
          }
          if (
            normalized.includes('BossSystem') ||
            normalized.includes('MoonLordSystem') ||
            normalized.includes('PlanteraSystem') ||
            normalized.includes('DestroyerSystem') ||
            normalized.includes('Skeletron') ||
            normalized.includes('QueenBeeSystem') ||
            normalized.includes('KingSlimeSystem') ||
            normalized.includes('ExtraBosses') ||
            normalized.includes('EventBossesAndWorldEventsSystem')
          ) {
            return 'chunk-bosses';
          }
          if (normalized.includes('/src/audio/')) {
            return 'chunk-audio';
          }
          if (normalized.includes('/src/ui/')) {
            return 'chunk-ui';
          }
          return undefined;
        },
      },
    },
  },
});
