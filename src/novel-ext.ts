/**
 * Novel TUI extension: inject wiki/todo + register pipeline slash commands + novel_pipeline tool.
 */
import * as fs from "node:fs";
import path from "node:path";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  hitDraftCap,
  parseDraftAllLimit,
  parseMergeMode,
  parseSceneArg,
  createPipeline,
} from "./pipeline.js";
import {
  markWriting,
  planDraftNext,
  planInspireStart,
  planNext,
  P1_PENDING_LABEL,
  settlePending,
  shouldBlockPipelineTool,
  shouldSettle,
  type Pending,
} from "./orchestrator.js";
import { formatList } from "./todo-file.js";
import { runWorldbookSubagent } from "./worldbook.js";
import { awaitAgentTurn } from "./agent-turn.js";

function labelLeaf(pi: ExtensionAPI, ctx: { sessionManager: { getLeafId(): string | null } }, name: string) {
  const id = ctx.sessionManager.getLeafId();
  if (id) pi.setLabel(id, name);
}

function toolText(text: string) {
  return { content: [{ type: "text" as const, text }], details: undefined };
}

/** After fire-and-forget sendUserMessage: wait for turn, or abort settle. */
async function afterSendWait(
  ctx: ExtensionCommandContext,
): Promise<boolean> {
  const turn = await awaitAgentTurn(ctx);
  if (turn === "never-started") {
    ctx.ui.notify("写作回合未启动，请重试", "error");
    return false;
  }
  return true;
}

export function createNovelExtension(labRoot: string) {
  const P = createPipeline(labRoot);

  return function novelExtension(pi: ExtensionAPI) {
    let statusExpanded = false;
    let pending: Pending | null = null;
    let pipelineTurnInjected = false;

    const refreshFooter = (ctx: { ui: { setStatus(id: string, text: string | undefined): void } }) => {
      ctx.ui.setStatus("novel", P.statusSummary());
    };

    const refreshPanel = (ctx: { ui: ExtensionCommandContext["ui"] }) => {
      if (!statusExpanded) return;
      ctx.ui.setWidget("novel-status", P.statusLines(), { placement: "aboveEditor" });
    };

    const refreshStatus = (ctx: { ui: ExtensionCommandContext["ui"] }) => {
      refreshFooter(ctx);
      refreshPanel(ctx);
    };

    const finishSettle = (
      ctx: { ui: ExtensionCommandContext["ui"]; sessionManager: ExtensionCommandContext["sessionManager"] },
      result: ReturnType<typeof settlePending>,
    ) => {
      if (result.ok) {
        labelLeaf(pi, ctx, result.label);
        ctx.ui.notify(result.message, "info");
      } else {
        ctx.ui.notify(result.message, "error");
        pi.sendMessage(
          {
            customType: "novel-gate-fail",
            content: `${result.message}。请用人话向用户说明缺什么，并建议下一步（不要改 TODO.md）。`,
            display: true,
          },
          { deliverAs: "followUp", triggerTurn: true },
        );
      }
      refreshStatus(ctx);
    };

    const runW1Sync = async (
      ctx: { ui: ExtensionCommandContext["ui"]; sessionManager: ExtensionCommandContext["sessionManager"] },
    ) => {
      if (!P.step10Ok() || !P.step9Ok() || !P.step8Ok()) {
        ctx.ui.notify("缺 Step8–10，无法 ingest。", "error");
        return false;
      }
      await runWorldbookSubagent(labRoot, P.INGEST);
      finishSettle(ctx, settlePending(P, { action: "next", id: "W1", phase: "writing" }));
      return true;
    };

    const clearPending = () => {
      pending = null;
      pipelineTurnInjected = false;
    };

    pi.on("session_start", async (_event, ctx) => {
      refreshFooter(ctx);
    });

    pi.on("session_shutdown", async () => {
      clearPending();
    });

    pi.on("before_agent_start", async () => {
      if (pending?.phase === "queued") {
        pending = markWriting(pending);
        pipelineTurnInjected = true;
      }

      const parts: string[] = ["## 编排注入", "", "### TODO", formatList(P.todoPath)];
      const next = P.nextOpen();
      parts.push(next ? `\n推进：**${next.id}**` : "\n全部完成。");
      if (pipelineTurnInjected) {
        parts.push("", "### pipeline-turn", "本回合为编排写作回合：禁止调用 novel_pipeline。写完产物即可。");
      }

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

    pi.on("agent_settled", async (_event, ctx) => {
      if (shouldSettle(pending)) {
        const current = pending!;
        clearPending();
        finishSettle(ctx, settlePending(P, current));
        return;
      }
      // followUp never entered writing (aborted/dropped) — don't leave tool wedged
      if (pending?.phase === "queued") clearPending();
    });

    pi.registerTool({
      name: "novel_pipeline",
      label: "Novel pipeline",
      description:
        "Trigger one novel orchestration step when the user clearly asks to advance the pipeline, write the next draft scene, or start Step1 from an inspiration note. Actions: next, draft_next, inspire_start (requires path).",
      promptGuidelines: [
        "Use novel_pipeline only when the user clearly asks to advance a stage, write the next draft scene, or start from a named inspiration.",
        "Do not call novel_pipeline for vague phrases like 继续/下一步 without a clear target; ask first.",
        "Do not call novel_pipeline during a pipeline-turn writing round.",
        "inspire_start needs path=inspiration/ideas/<file>.md; it does not check off S1.",
      ],
      parameters: Type.Object({
        action: Type.Union(
          [Type.Literal("next"), Type.Literal("draft_next"), Type.Literal("inspire_start")],
          {
            description:
              "next = one TODO stage; draft_next = one draft scene; inspire_start = Step1 candidate from inspiration (needs path)",
          },
        ),
        path: Type.Optional(
          Type.String({
            description: "For inspire_start: inspiration/ideas/<file>.md",
          }),
        ),
      }),
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        if (shouldBlockPipelineTool(pending, pipelineTurnInjected)) {
          return toolText("当前是编排写作回合，禁止再次调用 novel_pipeline。");
        }
        if (pending) {
          return toolText("已有待结算的编排步骤，请等待完成后再调用。");
        }

        let plan;
        if (params.action === "inspire_start") {
          const rel = params.path?.trim();
          if (!rel) return toolText("inspire_start 需要 path（inspiration/ideas/*.md）。");
          plan = planInspireStart(P, rel);
        } else {
          plan = params.action === "next" ? planNext(P) : planDraftNext(P);
        }
        if (plan.kind === "done" || plan.kind === "error") {
          return toolText(plan.message);
        }
        if (plan.kind === "w1-sync") {
          await runW1Sync(ctx);
          return toolText("已执行 W1 worldbook ingest（见门禁结果通知）。");
        }
        if (plan.kind === "settle-now") {
          finishSettle(ctx, settlePending(P, plan.pending));
          return toolText("P1 已达标，已勾选。");
        }

        pending = plan.pending;
        pi.sendUserMessage(plan.prompt, { deliverAs: "followUp" });
        if (plan.pending.action === "inspire_start") {
          return toolText(
            "已排队从灵感写 Step1 候选。本回合结束后自动开写；完成后不勾选 S1，请再 /next 走 S1 门禁。",
          );
        }
        const label =
          plan.pending.action === "next" ? plan.pending.id : `场景${plan.pending.n}`;
        return toolText(`已排队编排写作：${label}。本回合结束后自动开写，完成后由门禁勾选。`);
      },
    });

    pi.registerCommand("nstatus", {
      description: "展开/收起完整状态（footer 常驻一行摘要）",
      handler: async (_args, ctx) => {
        statusExpanded = !statusExpanded;
        if (statusExpanded) {
          ctx.ui.setWidget("novel-status", P.statusLines(), { placement: "aboveEditor" });
          ctx.ui.notify("已展开 novel 状态", "info");
        } else {
          ctx.ui.setWidget("novel-status", undefined);
          ctx.ui.notify("已收起 novel 状态", "info");
        }
        refreshFooter(ctx);
      },
    });

    pi.registerCommand("next", {
      description: "跑 TODO 下一阶段（门禁后打 label）",
      handler: async (_args, ctx) => {
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中，稍后再 /next", "warning");
          return;
        }
        const plan = planNext(P);
        if (plan.kind === "done") {
          ctx.ui.notify(plan.message, "info");
          refreshStatus(ctx);
          return;
        }
        if (plan.kind === "error") {
          ctx.ui.notify(plan.message, "error");
          return;
        }
        if (plan.kind === "w1-sync") {
          ctx.ui.notify(">>> W1", "info");
          await runW1Sync(ctx);
          return;
        }
        if (plan.kind === "settle-now") {
          finishSettle(ctx, settlePending(P, plan.pending));
          return;
        }
        if (plan.pending.action !== "next") return;
        ctx.ui.notify(`>>> ${plan.pending.id}`, "info");
        pi.sendUserMessage(plan.prompt);
        if (!(await afterSendWait(ctx))) return;
        finishSettle(ctx, settlePending(P, { ...plan.pending, phase: "writing" }));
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
          const plan = planNext(P);
          if (plan.kind === "done") {
            ctx.ui.notify(plan.message, "info");
            break;
          }
          if (plan.kind === "error") {
            ctx.ui.notify(plan.message, "error");
            break;
          }
          if (plan.kind === "w1-sync") {
            const ok = await runW1Sync(ctx);
            if (!ok) break;
            continue;
          }
          if (plan.kind === "settle-now") {
            const settled = settlePending(P, plan.pending);
            if (!settled.ok) {
              finishSettle(ctx, settled);
              break;
            }
            labelLeaf(pi, ctx, settled.label);
            ctx.ui.notify(settled.message, "info");
            continue;
          }
          pi.sendUserMessage(plan.prompt);
          if (!(await afterSendWait(ctx))) break;
          const settled = settlePending(P, { ...plan.pending, phase: "writing" });
          if (!settled.ok) {
            finishSettle(ctx, settled);
            break;
          }
          labelLeaf(pi, ctx, settled.label);
          ctx.ui.notify(settled.message, "info");
          if (settled.label === P1_PENDING_LABEL) break;
        }
        refreshStatus(ctx);
      },
    });

    pi.registerCommand("draft-next", {
      description: "续写下一缺场",
      handler: async (_args, ctx) => {
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中", "warning");
          return;
        }
        const plan = planDraftNext(P);
        if (plan.kind === "done") {
          ctx.ui.notify(plan.message, "info");
          return;
        }
        if (plan.kind === "error") {
          ctx.ui.notify(plan.message, "error");
          return;
        }
        if (plan.kind !== "followUp" || plan.pending.action !== "draft_next") return;
        ctx.ui.notify(`draft-next: 场景${plan.pending.n}`, "info");
        pi.sendUserMessage(plan.prompt);
        if (!(await afterSendWait(ctx))) return;
        finishSettle(ctx, settlePending(P, { ...plan.pending, phase: "writing" }));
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
          const plan = planDraftNext(P);
          if (plan.kind === "done") {
            ctx.ui.notify(wrote === 0 ? plan.message : `完成，本轮 ${wrote} 场`, "info");
            break;
          }
          if (plan.kind === "error") {
            ctx.ui.notify(plan.message, "error");
            break;
          }
          if (plan.kind !== "followUp" || plan.pending.action !== "draft_next") break;
          pi.sendUserMessage(plan.prompt);
          if (!(await afterSendWait(ctx))) break;
          const settled = settlePending(P, { ...plan.pending, phase: "writing" });
          if (!settled.ok) {
            finishSettle(ctx, {
              ok: false,
              message: `${settled.message}（已写 ${wrote}）`,
            });
            break;
          }
          labelLeaf(pi, ctx, settled.label);
          wrote++;
        }
        refreshStatus(ctx);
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
        if (!(await afterSendWait(ctx))) return;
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
        if (!(await afterSendWait(ctx))) return;
        if (!P.draftSceneOk(n)) {
          ctx.ui.notify("门禁失败：坏版也需 ≥400 字", "error");
          return;
        }
        ctx.ui.notify(`已写砸。用内置 /tree 回跳，再 /rewrite-draft ${n}`, "warning");
      },
    });

    pi.registerCommand("accept-note", {
      description: "把 _inbox 条目移入正式灵感/素材目录",
      handler: async (args, ctx) => {
        const rel = args.trim();
        if (!rel) {
          ctx.ui.notify("用法：/accept-note <inbox相对路径>", "warning");
          return;
        }
        const r = P.acceptNote(rel);
        if (!r.ok) {
          ctx.ui.notify(r.msg, "error");
          return;
        }
        ctx.ui.notify(`已入库：${r.from} → ${r.to}`, "info");
        const next = P.nextOpen();
        if (next?.id === "P1" && P.verify("P1")) {
          P.markDone("P1");
          labelLeaf(pi, ctx, "P1-ok");
          ctx.ui.notify("P1 完成", "info");
        }
        refreshStatus(ctx);
      },
    });

    pi.registerCommand("inspire-start", {
      description: "从正式灵感写出 Step1 候选（不勾 S1）",
      handler: async (args, ctx) => {
        const rel = args.trim();
        if (!rel) {
          ctx.ui.notify("用法：/inspire-start inspiration/ideas/<file>.md", "warning");
          return;
        }
        if (!ctx.isIdle()) {
          ctx.ui.notify("Agent 忙碌中", "warning");
          return;
        }
        const plan = planInspireStart(P, rel);
        if (plan.kind === "error") {
          ctx.ui.notify(plan.message, "error");
          return;
        }
        if (plan.kind !== "followUp" || plan.pending.action !== "inspire_start") return;
        ctx.ui.notify(`inspire-start: ${rel}`, "info");
        pi.sendUserMessage(plan.prompt);
        if (!(await afterSendWait(ctx))) return;
        finishSettle(ctx, settlePending(P, { ...plan.pending, phase: "writing" }));
      },
    });
  };
}
