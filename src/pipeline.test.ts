import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createPipeline } from "./pipeline.js";

const temps: string[] = [];

function tempLab(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opennovel-lab-"));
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

/** Exactly 8 scene rows with required headers — just enough for step8Ok. */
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

/** ≥8 ## 场景N sections and ≥1500 chars. */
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

afterEach(() => {
  while (temps.length) {
    fs.rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe("createPipeline", () => {
  const validIdea =
    "# 灵感：黑箱邮差\n一个送信人不知信件内容，却被全城追杀；他必须把未拆封的信送到指定人手中。\n";
  const validMat =
    "# 设定参考\n都市奇幻：信是活的，打开即契约；未拆封时无人知晓内容，拆封者背负诅咒。\n";

  const validOverview =
    "# 笔记总览\n## 故事核\n黑箱邮差被追杀却不知信中内容。\n## 文风锚点\n冷静短句。\n## 不可妥协设定\n信未拆封前无人知晓内容。\n";

  it("verify P1 needs overview + ≥1 valid idea + ≥1 valid material", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    expect(P.verify("P1")).toBe(false);

    writeRel(lab, "notes/ideas/spark.md", "# 灵感\n太短\n");
    writeRel(lab, "notes/setting/ref.md", validMat);
    writeRel(lab, "notes/overview.md", validOverview);
    expect(P.verify("P1")).toBe(false);

    writeRel(
      lab,
      "notes/ideas/spark.md",
      "# " + "长标题无正文不足以过门".repeat(5) + "\n",
    );
    expect(P.verify("P1")).toBe(false);

    writeRel(lab, "notes/ideas/spark.md", validIdea);
    expect(P.verify("P1")).toBe(true);

    // missing overview fails even with valid idea+material
    fs.unlinkSync(path.join(lab, "notes/overview.md"));
    expect(P.verify("P1")).toBe(false);
  });

  it("refreshIndexes rebuilds notes index from formal entries", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    writeRel(lab, "notes/ideas/spark.md", validIdea);
    P.refreshNotesIndex();
    expect(fs.readFileSync(path.join(lab, "notes/index.md"), "utf8")).toContain(
      "notes/ideas/spark.md",
    );
  });

  it("promptFor P1 mentions direct write to notes and overview", () => {
    const lab = tempLab();
    const prompt = createPipeline(lab).promptFor("P1");
    expect(prompt).toContain("P1");
    expect(prompt).toContain("notes/ideas");
    expect(prompt).toContain("notes/overview.md");
    expect(prompt).not.toContain("/accept-note");
    expect(prompt).not.toContain("_inbox");
  });

  it("pickInspireStart refuses finalized step-01 and accepts draft/missing", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    writeRel(lab, "notes/ideas/spark.md", validIdea);

    expect(P.pickInspireStart("notes/ideas/spark.md").kind).toBe("run");

    writeRel(lab, "novel/step-01-one-sentence.md", "# Step 1 · 一句话摘要\n定稿一句。\n");
    const blocked = P.pickInspireStart("notes/ideas/spark.md");
    expect(blocked.kind).toBe("fail");
    if (blocked.kind === "fail") expect(blocked.msg).toMatch(/定稿/);

    writeRel(
      lab,
      "novel/step-01-one-sentence.md",
      "<!-- novel-draft -->\n# Step 1 · 一句话摘要\n旧草稿。\n",
    );
    const again = P.pickInspireStart("notes/ideas/spark.md");
    expect(again.kind).toBe("run");
    if (again.kind === "run") {
      expect(again.prompt).toContain("notes/ideas/spark.md");
      expect(again.prompt).toContain("<!-- novel-draft -->");
      expect(again.prompt).toContain("novel/step-01-one-sentence.md");
      expect(again.prompt).toContain("notes/overview.md");
    }
  });

  it("promptFor S1 and INGEST point at notes index/overview", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    const s1 = P.promptFor("S1") ?? "";
    expect(s1).toContain("notes/index.md");
    expect(s1).toContain("notes/overview.md");
    expect(P.INGEST).toContain("notes/");
    expect(P.INGEST).not.toContain("materials/");
  });

  it("statusLines reports notes idea/material counts", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] P1: notes\n");
    const P = createPipeline(lab);
    writeRel(lab, "notes/ideas/spark.md", validIdea);
    writeRel(lab, "notes/setting/ref.md", validMat);
    writeRel(lab, "notes/overview.md", validOverview);
    const line = P.statusLines().find((l) => l.includes("P1") && l.includes("OK"));
    expect(line).toMatch(/notes/);
    expect(line).toMatch(/ideas\(1\)/);
    expect(line).toMatch(/materials\(1\)/);
  });

  it("verify S1 fails without step1 file and passes when present", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    expect(P.verify("S1")).toBe(false);
    writeRel(lab, "novel/step-01-one-sentence.md", "# Step 1\n一句话\n");
    expect(P.verify("S1")).toBe(true);
  });

  it("verify S4 fails when synopsis is too short or under-headed", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    writeRel(
      lab,
      "novel/step-04-one-page-synopsis.md",
      "# Step 4\n\n## 段落1\n\n短\n\n## 段落2\n\n短\n",
    );
    expect(P.verify("S4")).toBe(false);

    writeRel(
      lab,
      "novel/step-04-one-page-synopsis.md",
      [
        "# Step 4 · 一页情节提纲",
        "",
        "## 段落1",
        "",
        pad("灾难一。", 60),
        "",
        "## 段落2",
        "",
        pad("灾难二。", 60),
        "",
        "## 段落3",
        "",
        pad("灾难三。", 60),
        "",
        "## 段落4",
        "",
        pad("结局。", 60),
        "",
      ].join("\n"),
    );
    expect(P.verify("S4")).toBe(true);
  });

  it("pickDraftNext fails without Step9, then returns the first missing draft", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    expect(P.pickDraftNext()).toEqual({
      kind: "fail",
      msg: "缺合格 Step9 场景计划，无法续写。",
    });

    writeRel(lab, "novel/step-09-scene-plans.md", step9Plans());
    writeRel(lab, "novel/draft/scene-01.md", draftBody(1));
    const next = P.pickDraftNext();
    expect(next.kind).toBe("run");
    if (next.kind === "run") {
      expect(next.n).toBe(2);
      expect(next.prompt).toContain("场景2");
      expect(next.prompt).toContain("novel/draft/scene-02.md");
    }
  });

  it("mergeChapters complete writes finished chapters and skips incomplete ones", () => {
    const lab = tempLab();
    const P = createPipeline(lab);
    // ch1 = scenes 1–2 (complete); ch2 = 3–4 (missing 4); filler rows 5–8 → ch3 incomplete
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

    const log = P.mergeChapters("complete");
    expect(log.some((l) => l.includes("写 novel/chapters/chapter-01.md"))).toBe(true);
    expect(log.some((l) => l.includes("跳过 第2章"))).toBe(true);

    const chapter1 = fs.readFileSync(path.join(lab, "novel/chapters/chapter-01.md"), "utf8");
    expect(chapter1.startsWith("# 第 1 章\n")).toBe(true);
    expect(chapter1).toContain("## 场景 1");
    expect(chapter1).toContain("## 场景 2");
    expect(chapter1).not.toContain("# 初稿");
    expect(fs.existsSync(path.join(lab, "novel/chapters/chapter-02.md"))).toBe(false);
  });

  it("statusLines reports missing step1 as --", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [ ] S1: step1\n");
    const lines = createPipeline(lab).statusLines();
    expect(lines.some((l) => l.includes("-- novel/step-01-one-sentence.md"))).toBe(true);
  });

  it("statusSummary shows next id, todo progress, and draft counts", () => {
    const lab = tempLab();
    writeRel(
      lab,
      "TODO.md",
      "- [x] S1: step1\n- [ ] S2: step2\n- [ ] S3: step3\n",
    );
    writeRel(
      lab,
      "novel/step-09-scene-plans.md",
      "## 场景1\nplan\n\n## 场景2\nplan\n\n## 场景3\nplan\n",
    );
    writeRel(lab, "novel/draft/scene-01.md", "# 初稿\n" + "字".repeat(400));
    expect(createPipeline(lab).statusSummary()).toBe("下一 S2 · todo 1/3 · draft 1/3");
  });

  it("statusSummary reports all done when no open todos", () => {
    const lab = tempLab();
    writeRel(lab, "TODO.md", "- [x] S1: step1\n- [x] S2: step2\n");
    expect(createPipeline(lab).statusSummary()).toBe("全部完成 · todo 2/2 · draft 0/0");
  });
});
