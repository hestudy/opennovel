import { describe, expect, it } from "vitest";
import {
  groupScenesByChapter,
  isChapterComplete,
  parseMergeMode,
  parseSceneChapters,
  planChapterMerges,
  renderChapterMarkdown,
  selectMergePlans,
} from "./chapter-merge.js";

const SAMPLE_STEP8 = [
  "# Step 8",
  "",
  "| # | POV | 地点 | 场景摘要 | 章 |",
  "| --- | --- | --- | --- | --- |",
  "| 1 | 甲 | 城 | 开场 | 1 |",
  "| 2 | 乙 | 街 | 冲突 | 1 |",
  "| 3 | 甲 | 庙 | 转折 | 2 |",
  "| 4 | 乙 | 桥 | 结局 | 2 |",
].join("\n");

describe("chapter-merge", () => {
  it("parseSceneChapters maps scene rows to chapters", () => {
    const rows = parseSceneChapters(SAMPLE_STEP8);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({ scene: 1, chapter: 1 });
    expect(rows[2]).toEqual({ scene: 3, chapter: 2 });
  });

  it("groupScenesByChapter sorts unique scenes per chapter", () => {
    const g = groupScenesByChapter(parseSceneChapters(SAMPLE_STEP8));
    expect(g.get(1)).toEqual([1, 2]);
    expect(g.get(2)).toEqual([3, 4]);
  });

  it("planChapterMerges reports present and missing drafts", () => {
    const plans = planChapterMerges(parseSceneChapters(SAMPLE_STEP8), [1, 2, 3], "novel/chapters");
    expect(plans).toHaveLength(2);
    expect(plans[0].outRel).toBe("novel/chapters/chapter-01.md");
    expect(plans[0].missing).toEqual([]);
    expect(plans[1].missing).toEqual([4]);
    expect(plans[1].present[0]).toBe(3);
  });

  it("selectMergePlans complete skips incomplete chapters", () => {
    const plans = planChapterMerges(parseSceneChapters(SAMPLE_STEP8), [1, 2, 3], "novel/chapters");
    const complete = selectMergePlans(plans, "complete");
    expect(complete.write).toHaveLength(1);
    expect(complete.write[0].chapter).toBe(1);
    expect(complete.skipped).toHaveLength(1);
    expect(complete.skipped[0].chapter).toBe(2);
    expect(isChapterComplete(plans[0])).toBe(true);
    expect(isChapterComplete(plans[1])).toBe(false);
  });

  it("selectMergePlans partial writes every chapter with any draft", () => {
    const plans = planChapterMerges(parseSceneChapters(SAMPLE_STEP8), [1, 2, 3], "novel/chapters");
    const partial = selectMergePlans(plans, "partial");
    expect(partial.write).toHaveLength(2);
    expect(partial.skipped).toHaveLength(0);
  });

  it("parseMergeMode accepts complete and partial", () => {
    expect(parseMergeMode("")).toBe("complete");
    expect(parseMergeMode("partial")).toBe("partial");
    expect(parseMergeMode("x")).toBeNull();
  });

  it("renderChapterMarkdown owns H1 and drops draft titles", () => {
    const md = renderChapterMarkdown(
      1,
      [
        { scene: 1, body: "# 初稿 · 场景1\n\n甲走了。" },
        { scene: 2, body: "# 初稿 · 场景2\n\n乙来了。" },
      ],
      [],
    );
    expect(md.startsWith("# 第 1 章\n")).toBe(true);
    expect(md).toContain("## 场景 1");
    expect(md).toContain("甲走了。");
    expect(md).not.toContain("# 初稿");
  });
});
