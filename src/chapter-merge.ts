/**
 * Merge draft/scene-NN.md into chapters/chapter-NN.md by Step8 「章」 column.
 * Deterministic — no LLM.
 */

export type SceneChapter = { scene: number; chapter: number };

function splitRow(line: string): string[] {
  const t = line.trim();
  if (!t.startsWith("|")) return [];
  return t
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

/** Parse | # | … | 章 | rows → scene↔chapter. Skips separator / bad rows. */
export function parseSceneChapters(text: string): SceneChapter[] {
  const lines = text.split(/\r?\n/);
  let sceneIdx = -1;
  let chapterIdx = -1;
  const out: SceneChapter[] = [];

  for (const line of lines) {
    const cells = splitRow(line);
    if (cells.length < 2) continue;

    if (sceneIdx < 0) {
      const iScene = cells.findIndex((c) => c === "#" || c === "场景" || /^#$/.test(c));
      const iCh = cells.findIndex((c) => c === "章" || /^chapter$/i.test(c));
      if (iScene >= 0 && iCh >= 0) {
        sceneIdx = iScene;
        chapterIdx = iCh;
      }
      continue;
    }

    if (/^[-:]+$/.test(cells.join("").replace(/\|/g, ""))) continue;
    if (cells.every((c) => /^[-:\s]+$/.test(c))) continue;

    const scene = Number(cells[sceneIdx]);
    const chapter = Number(cells[chapterIdx]);
    if (!Number.isInteger(scene) || scene < 1) continue;
    if (!Number.isInteger(chapter) || chapter < 1) continue;
    out.push({ scene, chapter });
  }
  return out;
}

/** chapter → sorted unique scene nums */
export function groupScenesByChapter(rows: SceneChapter[]): Map<number, number[]> {
  const m = new Map<number, number[]>();
  for (const { scene, chapter } of rows) {
    const list = m.get(chapter) ?? [];
    if (!list.includes(scene)) list.push(scene);
    m.set(chapter, list);
  }
  for (const [ch, list] of m) {
    list.sort((a, b) => a - b);
    m.set(ch, list);
  }
  return m;
}

export function chapterFileRel(chaptersDirRel: string, chapter: number): string {
  return `${chaptersDirRel}/chapter-${String(chapter).padStart(2, "0")}.md`;
}

/** Drop leading # title line so chapter file owns the H1. */
export function stripLeadingH1(body: string): string {
  return body.replace(/^#[^\n]*\n+/, "").trim();
}

export function renderChapterMarkdown(
  chapter: number,
  parts: { scene: number; body: string }[],
  missing: number[],
): string {
  const lines: string[] = [`# 第 ${chapter} 章`, ""];
  if (missing.length) {
    lines.push(`> 缺场：${missing.join(", ")}（仍按已有 draft 合并）`, "");
  }
  for (const p of parts) {
    lines.push(`## 场景 ${p.scene}`, "", stripLeadingH1(p.body), "");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

export type MergePlan = {
  chapter: number;
  scenes: number[];
  present: number[];
  missing: number[];
  outRel: string;
};

export function planChapterMerges(
  rows: SceneChapter[],
  haveDrafts: Iterable<number>,
  chaptersDirRel: string,
): MergePlan[] {
  const have = new Set(haveDrafts);
  const groups = groupScenesByChapter(rows);
  const plans: MergePlan[] = [];
  for (const [chapter, scenes] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    const present = scenes.filter((n) => have.has(n));
    if (present.length === 0) continue;
    const missing = scenes.filter((n) => !have.has(n));
    plans.push({
      chapter,
      scenes,
      present,
      missing,
      outRel: chapterFileRel(chaptersDirRel, chapter),
    });
  }
  return plans;
}

export type MergeMode = "complete" | "partial";

/** complete = 该章计划内场全部有 draft；partial = 有一场即可写（可标缺场） */
export function selectMergePlans(
  plans: MergePlan[],
  mode: MergeMode,
): { write: MergePlan[]; skipped: MergePlan[] } {
  if (mode === "partial") return { write: plans, skipped: [] };
  const write = plans.filter((p) => p.missing.length === 0);
  const skipped = plans.filter((p) => p.missing.length > 0);
  return { write, skipped };
}

/** ""|"complete" → complete；"partial" → partial；其他 → null */
export function parseMergeMode(raw: string): MergeMode | null {
  const s = raw.trim().toLowerCase();
  if (!s || s === "complete") return "complete";
  if (s === "partial") return "partial";
  return null;
}

export function isChapterComplete(plan: MergePlan): boolean {
  return plan.missing.length === 0 && plan.present.length > 0;
}

// --- self-check: npm run check ---
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sample = [
    "# Step 8",
    "",
    "| # | POV | 地点 | 场景摘要 | 章 |",
    "| --- | --- | --- | --- | --- |",
    "| 1 | 甲 | 城 | 开场 | 1 |",
    "| 2 | 乙 | 街 | 冲突 | 1 |",
    "| 3 | 甲 | 庙 | 转折 | 2 |",
    "| 4 | 乙 | 桥 | 结局 | 2 |",
  ].join("\n");

  const rows = parseSceneChapters(sample);
  console.assert(rows.length === 4, `rows ${rows.length}`);
  console.assert(rows[0].scene === 1 && rows[0].chapter === 1);
  console.assert(rows[2].scene === 3 && rows[2].chapter === 2);

  const g = groupScenesByChapter(rows);
  console.assert(JSON.stringify(g.get(1)) === "[1,2]");
  console.assert(JSON.stringify(g.get(2)) === "[3,4]");

  const plans = planChapterMerges(rows, [1, 2, 3], "novel/chapters");
  console.assert(plans.length === 2, `plans ${plans.length}`);
  console.assert(plans[0].outRel === "novel/chapters/chapter-01.md");
  console.assert(JSON.stringify(plans[0].missing) === "[]");
  console.assert(JSON.stringify(plans[1].missing) === "[4]");
  console.assert(plans[1].present[0] === 3);

  const complete = selectMergePlans(plans, "complete");
  console.assert(complete.write.length === 1 && complete.write[0].chapter === 1);
  console.assert(complete.skipped.length === 1 && complete.skipped[0].chapter === 2);
  console.assert(isChapterComplete(plans[0]) === true);
  console.assert(isChapterComplete(plans[1]) === false);

  const partial = selectMergePlans(plans, "partial");
  console.assert(partial.write.length === 2 && partial.skipped.length === 0);

  console.assert(parseMergeMode("") === "complete");
  console.assert(parseMergeMode("partial") === "partial");
  console.assert(parseMergeMode("x") === null);

  const md = renderChapterMarkdown(
    1,
    [
      { scene: 1, body: "# 初稿 · 场景1\n\n甲走了。" },
      { scene: 2, body: "# 初稿 · 场景2\n\n乙来了。" },
    ],
    [],
  );
  console.assert(md.startsWith("# 第 1 章\n"));
  console.assert(md.includes("## 场景 1"));
  console.assert(md.includes("甲走了。"));
  console.assert(!md.includes("# 初稿"));

  console.log("chapter-merge self-check ok");
}
