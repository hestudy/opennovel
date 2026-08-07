# OpenNovel

基于 [Pi coding agent](https://github.com/badlogic/pi-mono) 的雪花法中文小说 Agent（TUI）。

从 [learn-pi-novel-agent](https://github.com/hestudy/learn-pi-novel-agent) 课程 lab 0024 抽出的可运行产物。

## 要求

- Node.js 20+
- 已配置可用的 LLM API（与 Pi agent 相同）

## 启动

工作区 = **当前目录**（`cwd`）：`TODO.md`、`novel/`、`wiki/`、`inspiration/`、`materials/`、会话都写在这里。包内的 `prompts/`、`templates/` 只作只读资源。

```bash
npm install

# 本仓库根已有 TODO.md，可直接启动
npm start

# 新小说目录：先 init 再启动
mkdir my-novel && cd my-novel
npm start -- init          # 生成 TODO.md + novel/ + wiki/ + inspiration/ + materials/
npm start                  # 在该目录开 TUI
# 或：npm start -- init ./path/to/book && npm start -- ./path/to/book
```

缺 `TODO.md` 时拒绝启动，并提示先 `npm start -- init`。

主笔运行时说明见 `prompts/writer.md`（由 `src/main.ts` 注入）；给编码 Agent 的工程约定见根目录 `AGENTS.md`。

退出：输入 `/quit`，或空编辑器后按 `Ctrl+D`。  
（Windows / Cursor 集成终端里 `Ctrl+C` 可能被宿主吞掉。）

## 主要命令

| 命令 | 作用 |
|------|------|
| `/nstatus` | 展开/收起完整状态（footer 常驻一行摘要） |
| `/next` | 推进当前打开任务（也可自然语言，由主笔调 `novel_pipeline`） |
| `/run-all` | 跑完剩余雪花步骤（仅 slash） |
| `/draft-next` | 续写下一场（也可自然语言 `novel_pipeline`） |
| `/draft-all [N]` | 批量续写（可限场数） |
| `/merge-chapters [complete\|partial]` | 按章合并草稿 |
| `/rewrite-draft <n>` | 重写第 n 场 |
| `/tree` | 内置会话树 |

产物写在工作区的 `novel/`，开写前积累在 `inspiration/` 与 `materials/`，世界书在 `wiki/`（由 worldbook 子会话维护）。阶段清单见工作区 `TODO.md`（模板在包内 `templates/TODO.md`）。
