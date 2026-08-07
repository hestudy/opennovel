import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeCmdCtx, createFakePi } from "./fake-extension-api.js";
import { createNovelExtension } from "./novel-ext.js";
import { runWorldbookSubagent } from "./worldbook.js";

vi.mock("./worldbook.js", () => ({
  runWorldbookSubagent: vi.fn(async () => "ok"),
}));

const temps: string[] = [];

function tempLab(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opennovel-ext-"));
  temps.push(dir);
  return dir;
}

function writeRel(labRoot: string, rel: string, body: string): void {
  const abs = path.join(labRoot, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body, "utf8");
}

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + "字".repeat(n - s.length);
}

function step8Table(chapters: Array<[number, number]>): string {
  const lines = [
    "# Step 8 · 场景表",
    "",
    "| # | POV | 地点 | 场景摘要 | 章 |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (let i = 1; i <= 8; i++) {
    const chapter = chapters.find(([scene]) => scene === i)?.[1] ?? 1;
    lines.push(`| ${i} | 甲 | 城 | 摘要${i} | ${chapter} |`);
  }
  return lines.join("\n") + "\n";
}

function step9Plans(sceneCount = 8): string {
  const parts = ["# Step 9 · 场景叙事计划", ""];
  for (let i = 1; i <= sceneCount; i++) {
    parts.push(`## 场景${i}`, "", pad(`场景${i}计划与冲突。`, 200), "");
  }
  return parts.join("\n");
}

function draftBody(n: number): string {
  return `# 初稿 · 场景${n}\n\n${pad(`场景${n}正文。`, 400)}\n`;
}

async function mount(lab: string) {
  const pi = createFakePi();
  await createNovelExtension(lab)(pi.asApi());
  return pi;
}

/** Simulate Pi: sendUserMessage is async; agent becomes busy then idle after work. */
function beginTurn(
  pi: Awaited<ReturnType<typeof mount>>,
  onIdleWork?: () => void | Promise<void>,
) {
  let idle = true;
  const ctx = createFakeCmdCtx({
    isIdle: () => idle,
    waitForIdle: async () => {
      await onIdleWork?.();
      idle = true;
    },
  });
  pi.sendUserMessage.mockImplementation(() => {
    idle = false;
  });
  return ctx;
}

afterEach(() => {
  while (temps.length) {
    fs.rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

beforeEach(() => {
  vi.mocked(runWorldbookSubagent).mockClear();
});

describe("createNovelExtension", () => {
  it("registers all novel slash commands", async () => {
    const pi = await mount(tempLab());
    for (const name of [
      "nstatus",
      "next",
      "run-all",
      "draft-next",
      "draft-all",
      "merge-chapters",
      "rewrite-draft",
      "draft-bad",
      "accept-note",
      "inspire-start",
    ]) {
      expect(pi.commands.has(name)).toBe(true);
    }
  });

  it("/nstatus toggles full status widget; second call clears it", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("nstatus")!.handler("", ctx.asCtx());
    expect(ctx.ui.setWidget).toHaveBeenCalledWith(
      "novel-status",
      expect.any(Array),
      { placement: "aboveEditor" },
    );
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("novel", expect.stringContaining("下一 S1"));
    expect(ctx.ui.notify).toHaveBeenCalledWith("已展开 novel 状态", "info");

    await pi.commands.get("nstatus")!.handler("", ctx.asCtx());
    expect(ctx.ui.setWidget).toHaveBeenCalledWith("novel-status", undefined);
    expect(ctx.ui.notify).toHaveBeenCalledWith("已收起 novel 状态", "info");
  });

  it("session_start sets compact footer status", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    const handlers = pi.eventHandlers.get("session_start") ?? [];
    expect(handlers.length).toBeGreaterThan(0);
    await handlers[0]!({}, ctx.asCtx());
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("novel", expect.stringContaining("下一 S1"));
    expect(ctx.ui.setWidget).not.toHaveBeenCalled();
  });

  it("/next refuses when agent is busy", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx({ idle: false });
    await pi.commands.get("next")!.handler("", ctx.asCtx());
    expect(ctx.ui.notify).toHaveBeenCalledWith("Agent 忙碌中，稍后再 /next", "warning");
    expect(pi.sendUserMessage).not.toHaveBeenCalled();
  });

  it("/next notifies when all todos are done", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [x] S1: step1\n");
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("next")!.handler("", ctx.asCtx());
    expect(ctx.ui.notify).toHaveBeenCalledWith("全部完成。", "info");
    expect(pi.sendUserMessage).not.toHaveBeenCalled();
  });

  it("/next does not markDone when gate fails", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const ctx = beginTurn(pi);
    await pi.commands.get("next")!.handler("", ctx.asCtx());
    expect(pi.sendUserMessage).toHaveBeenCalled();
    expect(ctx.ui.notify).toHaveBeenCalledWith("门禁失败：S1", "error");
    expect(pi.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ customType: "novel-gate-fail" }),
      expect.objectContaining({ deliverAs: "followUp" }),
    );
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [ ] S1:");
    expect(pi.setLabel).not.toHaveBeenCalled();
  });

  it("/next marks done and labels leaf when gate passes", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const ctx = beginTurn(pi, () => {
      writeRel(lab, "novel/step-01-one-sentence.md", "# Step 1 · 一句话摘要\n主角要赢。\n");
    });
    await pi.commands.get("next")!.handler("", ctx.asCtx());
    expect(pi.sendUserMessage).toHaveBeenCalled();
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [x] S1:");
    expect(pi.setLabel).toHaveBeenCalledWith("leaf-1", "S1-ok");
    expect(ctx.ui.notify).toHaveBeenCalledWith("S1 完成", "info");
    expect(ctx.ui.setStatus).toHaveBeenCalledWith("novel", expect.any(String));
    expect(ctx.ui.setWidget).not.toHaveBeenCalled();
  });

  it("/next refreshes expanded panel when /nstatus is open", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const ctx = beginTurn(pi, () => {
      writeRel(lab, "novel/step-01-one-sentence.md", "# Step 1 · 一句话摘要\n主角要赢。\n");
    });
    await pi.commands.get("nstatus")!.handler("", ctx.asCtx());
    ctx.ui.setWidget.mockClear();
    await pi.commands.get("next")!.handler("", ctx.asCtx());
    expect(ctx.ui.setWidget).toHaveBeenCalledWith(
      "novel-status",
      expect.any(Array),
      { placement: "aboveEditor" },
    );
  });

  it("/draft-next fails without Step9", async () => {
    const lab = tempLab();
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("draft-next")!.handler("", ctx.asCtx());
    expect(ctx.ui.notify).toHaveBeenCalledWith("缺合格 Step9 场景计划，无法续写。", "error");
    expect(pi.sendUserMessage).not.toHaveBeenCalled();
  });

  it("/draft-next succeeds for the next missing scene", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [x] S10: drafts\n");
    writeRel(lab, "novel/step-09-scene-plans.md", step9Plans());
    writeRel(lab, "novel/draft/scene-01.md", draftBody(1));
    const pi = await mount(lab);
    const ctx = beginTurn(pi, () => {
      writeRel(lab, "novel/draft/scene-02.md", draftBody(2));
    });
    await pi.commands.get("draft-next")!.handler("", ctx.asCtx());
    expect(pi.sendUserMessage).toHaveBeenCalled();
    expect(pi.setLabel).toHaveBeenCalledWith("leaf-1", "D2-ok");
    expect(ctx.ui.notify).toHaveBeenCalledWith("场景2 完成", "info");
  });

  it("/merge-chapters rejects bad mode args", async () => {
    const lab = tempLab();
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("merge-chapters")!.handler("foo", ctx.asCtx());
    expect(ctx.ui.notify).toHaveBeenCalledWith("用法：/merge-chapters [complete|partial]", "warning");
    expect(ctx.ui.setWidget).not.toHaveBeenCalled();
  });

  it("/merge-chapters complete writes chapter and labels", async () => {
    const lab = tempLab();
    writeRel(
      lab,
      "novel/step-08-scene-list.md",
      step8Table([
        [1, 1],
        [2, 1],
        [3, 2],
        [4, 2],
        [5, 3],
        [6, 3],
        [7, 3],
        [8, 3],
      ]),
    );
    writeRel(lab, "novel/draft/scene-01.md", draftBody(1));
    writeRel(lab, "novel/draft/scene-02.md", draftBody(2));
    writeRel(lab, "novel/draft/scene-03.md", draftBody(3));

    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("merge-chapters")!.handler("complete", ctx.asCtx());

    expect(ctx.ui.setWidget).toHaveBeenCalledWith(
      "novel-merge",
      expect.any(Array),
      { placement: "aboveEditor" },
    );
    expect(fs.existsSync(path.join(lab, "novel/chapters/chapter-01.md"))).toBe(true);
    expect(pi.setLabel).toHaveBeenCalledWith("leaf-1", "chapters-complete");
  });

  it("before_agent_start injects todo and wiki index", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S3: characters\n");
    writeRel(lab, "wiki/index.md", "## 索引\n[[甲]]\n");
    const pi = await mount(lab);
    const handlers = pi.eventHandlers.get("before_agent_start");
    expect(handlers?.length).toBe(1);
    const result = await handlers![0]({} as never, {} as never);
    const content = (result as { message?: { content?: string } } | void)?.message?.content ?? "";
    expect(content).toContain("编排注入");
    expect(content).toContain("S3");
    expect(content).toContain("[[甲]]");
  });

  it("/next W1 without Step8–10 does not call worldbook", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] W1: ingest\n");
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("next")!.handler("", ctx.asCtx());
    expect(ctx.ui.notify).toHaveBeenCalledWith("缺 Step8–10，无法 ingest。", "error");
    expect(runWorldbookSubagent).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [ ] W1:");
  });

  it("registers novel_pipeline tool", async () => {
    const pi = await mount(tempLab());
    expect(pi.tools.has("novel_pipeline")).toBe(true);
  });

  it("novel_pipeline next queues followUp and settles on agent_settled", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const tool = pi.tools.get("novel_pipeline")!;
    const ctx = createFakeCmdCtx();

    const result = await tool.execute("t1", { action: "next" }, undefined, undefined, ctx.asCtx());
    expect(result.content[0]).toMatchObject({ type: "text" });
    expect(pi.sendUserMessage).toHaveBeenCalledWith(
      expect.stringContaining("novel-pipeline-turn"),
      { deliverAs: "followUp" },
    );

    const before = pi.eventHandlers.get("before_agent_start")!;
    await before[0]!({}, ctx.asCtx());

    writeRel(lab, "novel/step-01-one-sentence.md", "# Step 1 · 一句话摘要\n主角要赢。\n");
    const settled = pi.eventHandlers.get("agent_settled")!;
    await settled[0]!({}, ctx.asCtx());

    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [x] S1:");
    expect(ctx.ui.notify).toHaveBeenCalledWith("S1 完成", "info");
  });

  it("novel_pipeline rejects during pipeline writing turn", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const tool = pi.tools.get("novel_pipeline")!;
    const ctx = createFakeCmdCtx();

    await tool.execute("t1", { action: "next" }, undefined, undefined, ctx.asCtx());
    await pi.eventHandlers.get("before_agent_start")![0]!({}, ctx.asCtx());

    const blocked = await tool.execute("t2", { action: "next" }, undefined, undefined, ctx.asCtx());
    const text = (blocked.content[0] as { text: string }).text;
    expect(text).toMatch(/禁止/);
  });

  it("clears abandoned queued pending on agent_settled so tool is not wedged", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const pi = await mount(lab);
    const tool = pi.tools.get("novel_pipeline")!;
    const ctx = createFakeCmdCtx();

    await tool.execute("t1", { action: "next" }, undefined, undefined, ctx.asCtx());
    // no before_agent_start → still queued; settle abandons it
    await pi.eventHandlers.get("agent_settled")![0]!({}, ctx.asCtx());
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [ ] S1:");

    const again = await tool.execute("t2", { action: "next" }, undefined, undefined, ctx.asCtx());
    expect((again.content[0] as { text: string }).text).toMatch(/已排队/);
  });

  it("/accept-note moves inbox file into formal ideas", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: pre\n");
    writeRel(
      lab,
      "inspiration/_inbox/spark.md",
      "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n",
    );
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("accept-note")!.handler("inspiration/_inbox/spark.md", ctx.asCtx());
    expect(fs.existsSync(path.join(lab, "inspiration/ideas/spark.md"))).toBe(true);
    expect(ctx.ui.notify).toHaveBeenCalledWith(
      expect.stringContaining("已入库"),
      "info",
    );
  });

  it("/accept-note marks P1 done when both formal libs become ready", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: pre\n- [ ] S1: step1\n");
    writeRel(
      lab,
      "inspiration/ideas/spark.md",
      "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n",
    );
    writeRel(
      lab,
      "materials/_inbox/setting/ref.md",
      "# 设定参考\n都市奇幻：信是活的，打开即契约；未拆封时无人知晓内容，拆封者背负诅咒。\n",
    );
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands
      .get("accept-note")!
      .handler("materials/_inbox/setting/ref.md", ctx.asCtx());
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [x] P1:");
    expect(pi.setLabel).toHaveBeenCalledWith("leaf-1", "P1-ok");
    expect(ctx.ui.notify).toHaveBeenCalledWith("P1 完成", "info");
  });

  it("/next on ready P1 marks done without writing", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: pre\n- [ ] S1: step1\n");
    writeRel(
      lab,
      "inspiration/ideas/spark.md",
      "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n",
    );
    writeRel(
      lab,
      "materials/setting/ref.md",
      "# 设定参考\n都市奇幻：信是活的，打开即契约；未拆封时无人知晓内容，拆封者背负诅咒。\n",
    );
    const pi = await mount(lab);
    const ctx = createFakeCmdCtx();
    await pi.commands.get("next")!.handler("", ctx.asCtx());
    expect(pi.sendUserMessage).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [x] P1:");
    expect(ctx.ui.notify).toHaveBeenCalledWith("P1 完成", "info");
  });

  it("/inspire-start writes via agent and does not mark S1", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    writeRel(
      lab,
      "inspiration/ideas/spark.md",
      "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n",
    );
    const pi = await mount(lab);
    const ctx = beginTurn(pi, () => {
      writeRel(
        lab,
        "novel/step-01-one-sentence.md",
        "<!-- novel-draft -->\n# Step 1 · 一句话摘要\n送信人被追杀。\n",
      );
    });
    await pi.commands.get("inspire-start")!.handler("inspiration/ideas/spark.md", ctx.asCtx());
    expect(pi.sendUserMessage).toHaveBeenCalled();
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toContain("- [ ] S1:");
    expect(pi.setLabel).toHaveBeenCalledWith("leaf-1", "inspire-start-ok");
    expect(ctx.ui.notify).toHaveBeenCalledWith(
      "已从灵感写出 Step1 候选（未勾选 S1）",
      "info",
    );
  });

  it("novel_pipeline inspire_start requires path", async () => {
    const pi = await mount(tempLab());
    const tool = pi.tools.get("novel_pipeline")!;
    const ctx = createFakeCmdCtx();
    const result = await tool.execute(
      "t1",
      { action: "inspire_start" },
      undefined,
      undefined,
      ctx.asCtx(),
    );
    expect((result.content[0] as { text: string }).text).toMatch(/path/);
  });

  const validIdea =
    "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n";
  const validMat =
    "# 设定参考\n都市奇幻：信是活的，打开即契约；未拆封时无人知晓内容，拆封者背负诅咒。\n";

  it("/run-all with P1 ready then empty S1 write fails at S1 not P1", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: pre\n- [ ] S1: step1\n");
    writeRel(lab, "inspiration/ideas/spark.md", validIdea);
    writeRel(lab, "materials/setting/ref.md", validMat);
    const pi = await mount(lab);
    const ctx = beginTurn(pi);
    await pi.commands.get("run-all")!.handler("", ctx.asCtx());

    const todo = fs.readFileSync(path.join(lab, "TODO.md"), "utf8");
    expect(todo).toContain("- [x] P1:");
    expect(todo).toContain("- [ ] S1:");

    expect(pi.sendUserMessage).toHaveBeenCalled();
    const prompts = pi.sendUserMessage.mock.calls.map((c) => String(c[0]));
    expect(prompts.some((p) => p.includes("step-01") || p.includes("Step1") || p.includes("一句话"))).toBe(
      true,
    );

    const errorNotifies = ctx.ui.notify.mock.calls
      .filter((c) => c[1] === "error")
      .map((c) => String(c[0]));
    expect(errorNotifies.some((m) => m.includes("门禁失败：S1"))).toBe(true);
    expect(errorNotifies.some((m) => m.includes("门禁失败：P1"))).toBe(false);
  });

  it("/run-all when P1 already checked fails at S1 gate", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [x] P1: pre\n- [ ] S1: step1\n");
    writeRel(lab, "inspiration/ideas/spark.md", validIdea);
    writeRel(lab, "materials/setting/ref.md", validMat);
    const pi = await mount(lab);
    const ctx = beginTurn(pi);
    await pi.commands.get("run-all")!.handler("", ctx.asCtx());

    const errorNotifies = ctx.ui.notify.mock.calls
      .filter((c) => c[1] === "error")
      .map((c) => String(c[0]));
    expect(errorNotifies).toContain("门禁失败：S1");
  });

  it("/next does not settle before agent becomes busy (Pi fire-and-forget race)", async () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S7: bibles\n");
    const pi = await mount(lab);
    // Stay idle forever after send — old waitForIdle would settle immediately
    const ctx = createFakeCmdCtx({
      isIdle: () => true,
      waitForIdle: async () => {},
    });
    // Short-circuit: awaitAgentTurn with always-idle uses real timers; spy by
    // making startTimeout tiny via never becoming busy → never-started path.
    // Use beginTurn-like but never flip busy: mock send without flipping.
    // Force never-started by idle always true + tiny timeout isn't injectable
    // from here; instead verify send was called and settle did NOT gate-fail
    // when turn never starts — afterSendWait notifies 写作回合未启动.
    // Override: keep idle true; afterSendWait polls 15s — too slow.
    // Use fake timers.
    vi.useFakeTimers();
    const run = pi.commands.get("next")!.handler("", ctx.asCtx());
    await vi.advanceTimersByTimeAsync(16_000);
    await run;
    vi.useRealTimers();
    expect(pi.sendUserMessage).toHaveBeenCalled();
    expect(ctx.ui.notify).toHaveBeenCalledWith("写作回合未启动，请重试", "error");
    expect(ctx.ui.notify).not.toHaveBeenCalledWith("门禁失败：S7", "error");
    expect(pi.sendMessage).not.toHaveBeenCalled();
  });
});
