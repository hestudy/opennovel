/**
 * Novel TUI extension: inject wiki/todo + register pipeline slash commands.
 */
import * as fs from "node:fs";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  createPipeline,
  hitDraftCap,
  parseDraftAllLimit,
  parseMergeMode,
  parseSceneArg,
} from "./pipeline.js";
import { formatList } from "./todo-file.js";
import { runWorldbookSubagent } from "./worldbook.js";

function labelLeaf(pi: ExtensionAPI, ctx: { sessionManager: { getLeafId(): string | null } }, name: string) {
  const id = ctx.sessionManager.getLeafId();
  if (id) pi.setLabel(id, name);
}

export function createNovelExtension(labRoot: string) {
  const P = createPipeline(labRoot);

  return function novelExtension(pi: ExtensionAPI) {
    pi.on("before_agent_start", async () => {
      const parts: string[] = ["## 编排注入", "", "### TODO", formatList(P.todoPath)];
      const next = P.nextOpen();
      parts.push(next ? `\n推进：**${next.id}**` : "\n全部完成。");

      const indexPath = path.join(labRoot, P.wikiIndexRel);
      if (fs.existsSync(indexPath)) {
        let idx = fs.readFileSync(indexPath, "utf8").trim();
        if (idx.length > P.INDEX_MAX) idx = idx.slice(0, P.INDEX_MAX) + "\n…(截断)";
        parts.push("", "### 世界书索引", idx);
      }

      return {
        message: {
          customType: "skeleton-inject",
          content: parts.join("\n"),
          display: true,
        },
      };
    });

    pi.registerCommand("nstatus", {
      description: "小说流水线状态（widget）",
      handler: async (_args, ctx) => {
        ctx.ui.setWidget("novel-status", P.statusLines(), { placement: "aboveEditor" });
        ctx.ui.notify("已更新 novel 状态", "info");
      },
    });

    pi.registerCommand("next", {
      description: "跑 TODO 下一阶段（门禁后打 label）",
      handler: async (_args, ctx) => {
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中，稍后再 /next", "warning");
          return;
        }
        const next = P.nextOpen();
        if (!next) {
          ctx.ui.notify("全部完成。", "info");
          return;
        }
        ctx.ui.notify(`>>> ${next.id}`, "info");

        if (next.id === "W1") {
          if (!P.step10Ok() || !P.step9Ok() || !P.step8Ok()) {
            ctx.ui.notify("缺 Step8–10，无法 ingest。", "error");
            return;
          }
          await runWorldbookSubagent(labRoot, P.INGEST);
        } else {
          const prompt = P.promptFor(next.id);
          if (!prompt) {
            ctx.ui.notify(`未知任务 ${next.id}`, "error");
            return;
          }
          pi.sendUserMessage(prompt);
          await ctx.waitForIdle();
        }

        if (!P.verify(next.id)) {
          ctx.ui.notify(`门禁失败：${next.id}`, "error");
          return;
        }
        P.markDone(next.id);
        labelLeaf(pi, ctx, `${next.id}-ok`);
        ctx.ui.setWidget("novel-status", P.statusLines(), { placement: "aboveEditor" });
        ctx.ui.notify(`${next.id} 完成`, "info");
      },
    });

    pi.registerCommand("run-all", {
      description: "循环 /next 直到完成或门禁失败",
      handler: async (_args, ctx) => {
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中", "warning");
          return;
        }
        while (true) {
          const next = P.nextOpen();
          if (!next) {
            ctx.ui.notify("全部完成。", "info");
            break;
          }
          // reuse next command logic via one step
          if (next.id === "W1") {
            if (!P.step10Ok() || !P.step9Ok() || !P.step8Ok()) {
              ctx.ui.notify("缺 Step8–10，无法 ingest。", "error");
              break;
            }
            await runWorldbookSubagent(labRoot, P.INGEST);
          } else {
            const prompt = P.promptFor(next.id);
            if (!prompt) {
              ctx.ui.notify(`未知任务 ${next.id}`, "error");
              break;
            }
            pi.sendUserMessage(prompt);
            await ctx.waitForIdle();
          }
          if (!P.verify(next.id)) {
            ctx.ui.notify(`门禁失败：${next.id}`, "error");
            break;
          }
          P.markDone(next.id);
          labelLeaf(pi, ctx, `${next.id}-ok`);
        }
        ctx.ui.setWidget("novel-status", P.statusLines(), { placement: "aboveEditor" });
      },
    });

    pi.registerCommand("draft-next", {
      description: "续写下一缺场",
      handler: async (_args, ctx) => {
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中", "warning");
          return;
        }
        const pick = P.pickDraftNext();
        if (pick.kind !== "run") {
          ctx.ui.notify(pick.msg, pick.kind === "fail" ? "error" : "info");
          return;
        }
        ctx.ui.notify(`draft-next: 场景${pick.n}`, "info");
        pi.sendUserMessage(pick.prompt);
        await ctx.waitForIdle();
        if (!P.draftSceneOk(pick.n)) {
          ctx.ui.notify(`门禁失败：场景${pick.n}`, "error");
          return;
        }
        labelLeaf(pi, ctx, `D${pick.n}-ok`);
        ctx.ui.setWidget("novel-status", P.statusLines(), { placement: "aboveEditor" });
        ctx.ui.notify(`场景${pick.n} 完成`, "info");
      },
    });

    pi.registerCommand("draft-all", {
      description: "批量续写；可选 N=本轮上限",
      getArgumentCompletions: (prefix) => {
        const opts = ["1", "2", "3"].filter((x) => x.startsWith(prefix));
        return opts.length ? opts.map((value) => ({ value, label: value })) : null;
      },
      handler: async (args, ctx) => {
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中", "warning");
          return;
        }
        const max = parseDraftAllLimit(args);
        if (max === null) {
          ctx.ui.notify("用法：/draft-all [N]", "warning");
          return;
        }
        let wrote = 0;
        if (max !== undefined) ctx.ui.notify(`本轮上限 ${max} 场`, "info");
        while (true) {
          if (hitDraftCap(wrote, max)) {
            ctx.ui.notify(`已达本轮上限 ${max}`, "info");
            break;
          }
          const pick = P.pickDraftNext();
          if (pick.kind === "done") {
            ctx.ui.notify(wrote === 0 ? "无需续写" : `完成，本轮 ${wrote} 场`, "info");
            break;
          }
          if (pick.kind === "fail") {
            ctx.ui.notify(pick.msg, "error");
            break;
          }
          pi.sendUserMessage(pick.prompt);
          await ctx.waitForIdle();
          if (!P.draftSceneOk(pick.n)) {
            ctx.ui.notify(`门禁失败：场景${pick.n}（已写 ${wrote}）`, "error");
            break;
          }
          labelLeaf(pi, ctx, `D${pick.n}-ok`);
          wrote++;
        }
        ctx.ui.setWidget("novel-status", P.statusLines(), { placement: "aboveEditor" });
      },
    });

    pi.registerCommand("merge-chapters", {
      description: "导出章；默认 complete，可选 partial",
      getArgumentCompletions: (prefix) => {
        const opts = ["complete", "partial"].filter((x) => x.startsWith(prefix));
        return opts.length ? opts.map((value) => ({ value, label: value })) : null;
      },
      handler: async (args, ctx) => {
        const mode = parseMergeMode(args);
        if (!mode) {
          ctx.ui.notify("用法：/merge-chapters [complete|partial]", "warning");
          return;
        }
        const log = P.mergeChapters(mode);
        ctx.ui.setWidget("novel-merge", log, { placement: "aboveEditor" });
        labelLeaf(pi, ctx, mode === "complete" ? "chapters-complete" : "chapters-partial");
        ctx.ui.notify(log[log.length - 1] ?? "merge done", "info");
      },
    });

    pi.registerCommand("rewrite-draft", {
      description: "按当前上下文重写第 n 场",
      handler: async (args, ctx) => {
        const n = parseSceneArg(args);
        if (!n) {
          ctx.ui.notify("用法：/rewrite-draft <n>", "warning");
          return;
        }
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中", "warning");
          return;
        }
        if (!P.step9Ok()) {
          ctx.ui.notify("缺合格 Step9", "error");
          return;
        }
        pi.sendUserMessage(P.promptRewriteDraft(n));
        await ctx.waitForIdle();
        if (!P.draftSceneOk(n)) {
          ctx.ui.notify(`门禁失败：场景${n}`, "error");
          return;
        }
        labelLeaf(pi, ctx, `D${n}-rewritten`);
        ctx.ui.notify(`场景${n} 已重写`, "info");
      },
    });

    pi.registerCommand("draft-bad", {
      description: "故意写砸第 n 场（练 /tree 回跳）",
      handler: async (args, ctx) => {
        const n = parseSceneArg(args);
        if (!n) {
          ctx.ui.notify("用法：/draft-bad <n>", "warning");
          return;
        }
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中", "warning");
          return;
        }
        pi.sendUserMessage(P.promptDraftBad(n));
        await ctx.waitForIdle();
        if (!P.draftSceneOk(n)) {
          ctx.ui.notify("门禁失败：坏版也需 ≥400 字", "error");
          return;
        }
        ctx.ui.notify(`已写砸。用内置 /tree 回跳，再 /rewrite-draft ${n}`, "warning");
      },
    });
  };
}
