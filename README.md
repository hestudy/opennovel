# OpenNovel

基于 [Pi coding agent](https://github.com/badlogic/pi-mono) 的雪花法中文小说 Agent（TUI）。

从 [learn-pi-novel-agent](https://github.com/hestudy/learn-pi-novel-agent) 课程 lab 0024 抽出的可运行产物。

## 要求

- Node.js 20+
- 已配置可用的 LLM API（与 Pi agent 相同）

## 启动

```bash
npm install
npm start
```

主笔运行时说明见 `prompts/writer.md`（由 `src/main.ts` 注入）；给编码 Agent 的工程约定见根目录 `AGENTS.md`。

退出：输入 `/quit`，或空编辑器后按 `Ctrl+D`。  
（Windows / Cursor 集成终端里 `Ctrl+C` 可能被宿主吞掉。）

## 主要命令

| 命令 | 作用 |
|------|------|
| `/nstatus` | 任务与草稿状态 |
| `/next` | 推进当前打开任务 |
| `/run-all` | 跑完剩余雪花步骤 |
| `/draft-next` | 续写下一场 |
| `/draft-all [N]` | 批量续写（可限场数） |
| `/merge-chapters [complete\|partial]` | 按章合并草稿 |
| `/rewrite-draft <n>` | 重写第 n 场 |
| `/tree` | 内置会话树 |

产物写在 `novel/`，世界书在 `wiki/`（由 worldbook 子会话维护）。阶段清单见 `TODO.md`。
