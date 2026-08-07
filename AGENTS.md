# OpenNovel · 工程约定

给编码 Agent / 贡献者的仓库约定。主笔运行时人格在 `prompts/writer.md`（由 `src/main.ts` 注入），不要把角色说明写回本文件。

- 栈：Node 20+、TypeScript（tsx）、Pi TUI；`npm start` 启动小说 Agent，`npm test` 跑 Vitest
- 工作区：lab = `cwd`（或 argv 路径）；包根只供 `prompts/`、`templates/`。新目录先 `npm start -- init`
- TDD：在约定 seam 上 red→green 竖切——`lab-paths` / `parseCli` / `orchestrator` / `draft-queue` / `chapter-merge` / `todo-file` / `createPipeline` / `createNovelExtension`
- TUI/命令/tool 测假 `ExtensionAPI`（`src/fake-extension-api.ts` + `src/novel-ext.test.ts`）；不要自建终端模拟或真 `InteractiveMode` E2E；LLM 边界 mock `worldbook`
- NL 触发：主笔 `novel_pipeline` tool → 两段式 followUp + 门禁结算；slash 仍同步；`TODO.md` 仅编排勾选
- 产物：lab 下 `novel/`、`wiki/`、`inspiration/`、`materials/`；阶段清单 `TODO.md`（编排层勾选）
- 会话树用内置 `/tree`，不要自造 readline
- 中文沟通
