import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createPipeline } from "./pipeline.js";
import {
  PIPELINE_TURN_MARKER,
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

const temps: string[] = [];

function tempLab(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opennovel-orch-"));
  temps.push(dir);
  return dir;
}

function writeRel(lab: string, rel: string, body: string): void {
  const abs = path.join(lab, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body, "utf8");
}

afterEach(() => {
  while (temps.length) {
    fs.rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe("orchestrator", () => {
  it("planNext returns done when no open todos", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [x] S1: step1\n");
    expect(planNext(createPipeline(lab))).toEqual({
      kind: "done",
      message: "全部完成。",
    });
  });

  it("planNext returns followUp with prompt and queued pending for S1", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const plan = planNext(createPipeline(lab));
    expect(plan.kind).toBe("followUp");
    if (plan.kind !== "followUp") return;
    expect(plan.pending).toEqual({ action: "next", id: "S1", phase: "queued" });
    expect(plan.prompt).toContain(PIPELINE_TURN_MARKER);
    expect(plan.prompt).toContain("一句话");
  });

  it("planNext returns w1-sync for W1", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] W1: ingest\n");
    expect(planNext(createPipeline(lab))).toEqual({ kind: "w1-sync", id: "W1" });
  });

  it("shouldSettle only when phase is writing", () => {
    const queued: Pending = { action: "next", id: "S1", phase: "queued" };
    expect(shouldSettle(queued)).toBe(false);
    expect(shouldSettle(markWriting(queued))).toBe(true);
  });

  it("shouldBlockPipelineTool when writing or after marker in prompt context", () => {
    expect(shouldBlockPipelineTool(null, false)).toBe(false);
    expect(shouldBlockPipelineTool({ action: "next", id: "S1", phase: "writing" }, false)).toBe(true);
    expect(shouldBlockPipelineTool(null, true)).toBe(true);
  });

  it("settlePending marks next done when verify passes", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    writeRel(lab, "novel/step-01-one-sentence.md", "# Step 1 · 一句话摘要\n主角要赢。\n");
    const P = createPipeline(lab);
    const result = settlePending(P, { action: "next", id: "S1", phase: "writing" });
    expect(result).toEqual({ ok: true, message: "S1 完成", label: "S1-ok" });
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [x] S1:");
  });

  it("settlePending fails without marking when verify fails", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const P = createPipeline(lab);
    const result = settlePending(P, { action: "next", id: "S1", phase: "writing" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/门禁失败：S1/);
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [ ] S1:");
  });

  it("planDraftNext returns followUp for next missing scene", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [x] S10: drafts\n");
    const plans = ["# Step 9 · 场景叙事计划", ""];
    for (let i = 1; i <= 8; i++) {
      plans.push(`## 场景${i}`, "", `${"计划与冲突。".repeat(40)}`, "");
    }
    writeRel(lab, "novel/step-09-scene-plans.md", plans.join("\n"));
    writeRel(lab, "novel/draft/scene-01.md", `# 初稿\n\n${"字".repeat(400)}\n`);
    const plan = planDraftNext(createPipeline(lab));
    expect(plan.kind).toBe("followUp");
    if (plan.kind !== "followUp") return;
    expect(plan.pending).toEqual({ action: "draft_next", n: 2, phase: "queued" });
    expect(plan.prompt).toContain(PIPELINE_TURN_MARKER);
    expect(plan.prompt).toContain("场景2");
  });

  it("planInspireStart settles step-01 without marking S1", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    writeRel(
      lab,
      "notes/ideas/spark.md",
      "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n",
    );
    const P = createPipeline(lab);
    const plan = planInspireStart(P, "notes/ideas/spark.md");
    expect(plan.kind).toBe("followUp");
    if (plan.kind !== "followUp") return;
    expect(plan.pending).toEqual({ action: "inspire_start", phase: "queued" });

    writeRel(lab, "novel/step-01-one-sentence.md", "<!-- novel-draft -->\n# Step 1\n一句。\n");
    const settled = settlePending(P, { action: "inspire_start", phase: "writing" });
    expect(settled.ok).toBe(true);
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [ ] S1:");
  });

  const validIdea =
    "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n";
  const validMat =
    "# 设定参考\n都市奇幻：信是活的，打开即契约；未拆封时无人知晓内容，拆封者背负诅咒。\n";
  const validOverview =
    "# 笔记总览\n## 故事核\n黑箱邮差被追杀却不知信中内容。\n## 文风锚点\n冷静短句。\n## 不可妥协设定\n信未拆封前无人知晓内容。\n";

  it("settlePending soft-succeeds P1 when notes incomplete", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: pre\n");
    writeRel(lab, "notes/ideas/spark.md", validIdea);
    const P = createPipeline(lab);
    const settled = settlePending(P, { action: "next", id: "P1", phase: "writing" });
    expect(settled).toEqual({
      ok: true,
      message: "P1 未达标：请补齐 notes/overview 与 ideas/素材 后再 /next（或继续积累）",
      label: P1_PENDING_LABEL,
    });
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [ ] P1:");
  });

  it("settlePending marks P1 done when formal libs are ready", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: pre\n");
    writeRel(lab, "notes/ideas/spark.md", validIdea);
    writeRel(lab, "notes/setting/ref.md", validMat);
    writeRel(lab, "notes/overview.md", validOverview);
    const P = createPipeline(lab);
    const settled = settlePending(P, { action: "next", id: "P1", phase: "writing" });
    expect(settled).toEqual({ ok: true, message: "P1 完成", label: "P1-ok" });
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [x] P1:");
  });

  it("planNext settle-now when P1 already verifies", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: pre\n- [ ] S1: step1\n");
    writeRel(lab, "notes/ideas/spark.md", validIdea);
    writeRel(lab, "notes/setting/ref.md", validMat);
    writeRel(lab, "notes/overview.md", validOverview);
    const plan = planNext(createPipeline(lab));
    expect(plan.kind).toBe("settle-now");
    if (plan.kind !== "settle-now") return;
    expect(plan.pending).toEqual({ action: "next", id: "P1", phase: "writing" });
  });
});
