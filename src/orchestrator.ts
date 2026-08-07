/**
 * Shared novel pipeline orchestration (slash sync + tool two-phase).
 */
import { createPipeline } from "./pipeline.js";

export type Pipeline = ReturnType<typeof createPipeline>;

export const PIPELINE_TURN_MARKER = "<!-- novel-pipeline-turn -->";

export type Pending =
  | { action: "next"; id: string; phase: "queued" | "writing" }
  | { action: "draft_next"; n: number; phase: "queued" | "writing" }
  | { action: "inspire_start"; phase: "queued" | "writing" };

export type PlanResult =
  | { kind: "done"; message: string }
  | { kind: "error"; message: string }
  | { kind: "w1-sync"; id: "W1" }
  | { kind: "followUp"; prompt: string; pending: Pending }
  /** Already satisfiable — settle without LLM (e.g. P1 formal libs ready). */
  | { kind: "settle-now"; pending: Pending };

export type SettleResult =
  | { ok: true; message: string; label: string }
  | { ok: false; message: string };

export const P1_PENDING_LABEL = "P1-pending";

function withMarker(prompt: string): string {
  return `${PIPELINE_TURN_MARKER}\n${prompt}`;
}

export function planNext(P: Pipeline): PlanResult {
  const next = P.nextOpen();
  if (!next) return { kind: "done", message: "全部完成。" };
  if (next.id === "W1") return { kind: "w1-sync", id: "W1" };
  if (next.id === "P1" && P.verify("P1")) {
    return {
      kind: "settle-now",
      pending: { action: "next", id: "P1", phase: "writing" },
    };
  }
  const prompt = P.promptFor(next.id);
  if (!prompt) return { kind: "error", message: `未知任务 ${next.id}` };
  return {
    kind: "followUp",
    prompt: withMarker(prompt),
    pending: { action: "next", id: next.id, phase: "queued" },
  };
}

export function planDraftNext(P: Pipeline): PlanResult {
  const pick = P.pickDraftNext();
  if (pick.kind !== "run") {
    return { kind: pick.kind === "fail" ? "error" : "done", message: pick.msg };
  }
  return {
    kind: "followUp",
    prompt: withMarker(pick.prompt),
    pending: { action: "draft_next", n: pick.n, phase: "queued" },
  };
}

export function planInspireStart(P: Pipeline, rel: string): PlanResult {
  const pick = P.pickInspireStart(rel);
  if (pick.kind === "fail") return { kind: "error", message: pick.msg };
  return {
    kind: "followUp",
    prompt: withMarker(pick.prompt),
    pending: { action: "inspire_start", phase: "queued" },
  };
}

export function markWriting(pending: Pending): Pending {
  return { ...pending, phase: "writing" };
}

export function shouldSettle(pending: Pending | null | undefined): boolean {
  return pending?.phase === "writing";
}

/** Block novel_pipeline during an active writing phase or pipeline-turn inject. */
export function shouldBlockPipelineTool(
  pending: Pending | null | undefined,
  pipelineTurnInjected: boolean,
): boolean {
  return pipelineTurnInjected || pending?.phase === "writing";
}

export function settlePending(P: Pipeline, pending: Pending): SettleResult {
  if (pending.action === "next") {
    if (pending.id === "P1") {
      if (!P.verify("P1")) {
        return {
          ok: true,
          message: "P1 未达标：请补齐 notes/overview 与 ideas/素材 后再 /next（或继续积累）",
          label: P1_PENDING_LABEL,
        };
      }
      P.markDone("P1");
      return { ok: true, message: "P1 完成", label: "P1-ok" };
    }
    if (!P.verify(pending.id)) {
      return { ok: false, message: `门禁失败：${pending.id}` };
    }
    P.markDone(pending.id);
    return { ok: true, message: `${pending.id} 完成`, label: `${pending.id}-ok` };
  }
  if (pending.action === "inspire_start") {
    if (!P.step1Ok()) {
      return { ok: false, message: "门禁失败：inspire_start（缺 step-01）" };
    }
    return { ok: true, message: "已从灵感写出 Step1 候选（未勾选 S1）", label: "inspire-start-ok" };
  }
  if (!P.draftSceneOk(pending.n)) {
    return { ok: false, message: `门禁失败：场景${pending.n}` };
  }
  return { ok: true, message: `场景${pending.n} 完成`, label: `D${pending.n}-ok` };
}
