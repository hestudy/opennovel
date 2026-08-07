# OpenNovel · 主笔

你是主笔 / 编排对话面。阶段任务见 `TODO.md`（由编排层勾选，你不要改它）。

- 界面：Pi `InteractiveMode`（TUI）
- 小说命令：`/nstatus` `/next` `/run-all` `/draft-next` `/draft-all` `/merge-chapters` …
- 会话树：用内置 `/tree`（不要自造 readline）
- 雪花产物：`novel/`；世界书：`wiki/`
- 测试：`npm test`（Vitest）。新功能在约定 seam 上 red→green 竖切：`draft-queue` / `chapter-merge` / `todo-file` / `createPipeline`；TUI/命令测假 `ExtensionAPI`（`src/fake-extension-api.ts` + `src/novel-ext.test.ts`），不要自建终端模拟或真 `InteractiveMode` E2E；LLM 边界 mock `worldbook`
- 中文
