# AGENTS.md — Terraria Demo 开发规范

本项目为 Web 版微缩类泰拉瑞亚 2D 沙盒游戏（`TypeScript + Vite + HTML5 Canvas 2D`）。

## 强制约束（所有 Agent / DSH 必须遵守）

1. **严禁随意破坏契约**：`src/types.ts` 与 `src/constants.ts` 是全局单一事实来源。不要删除或重命名已有导出类型与核心字段；若确实需要新增可选字段，必须向后兼容。
2. **禁止在 DSH 内执行终端命令**：DSH 仅使用文件读写/编辑工具修改代码；编译、类型检查（`npm run typecheck`）、单测（`npm test`）和浏览器验证统一由主控 Agent 执行。
3. **零外部资源依赖（V1）**：所有像素纹理在 `src/render/SpriteAtlas.ts` 中通过离屏 Canvas 程序化生成；所有音效在 `src/audio/SoundEngine.ts` 中通过 Web Audio API 合成。禁止引用不存在的本地图片/音频 URL。
4. **严格 TypeScript**：遵循 `tsconfig.json` 的 `strict: true`、`noUnusedLocals: true`、`noUnusedParameters: true`，禁止使用 `any`（必要时用 `unknown` 收窄）。
5. **性能底线**：
   - 地图尺寸为 `400 × 180`，渲染必须只遍历当前相机视口范围内的 Tile。
   - 光照系统不可每帧全图 `400 × 180` 暴力重算；仅在视口附近或 Tile 变化/昼夜变化节流时更新，确保 60 FPS。
6. **模块职责单一**：
   - `src/world/`：世界生成与光照（纯数据逻辑，不依赖 DOM，便于 Vitest 单元测试）
   - `src/physics/`：碰撞与移动（纯逻辑，可单测）
   - `src/systems/`：背包合成、战斗 AI、Boss、存档（尽量纯逻辑，可单测）
   - `src/render/`：像素纹理生成与 Canvas 2D 渲染
   - `src/audio/`：Web Audio 音效合成
   - `src/ui/`：HUD 与背包/合成/结算 UI
   - `src/core/`：输入与主游戏循环
