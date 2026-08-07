/**
 * Pre-snowflake accumulation: notes/ (ideas + setting/style/world) P1 helpers.
 */
import * as fs from "node:fs";
import path from "node:path";

export const STEP1_REL = "novel/step-01-one-sentence.md";
export const STEP1_DRAFT_MARKER = "<!-- novel-draft -->";
export const ENTRY_MIN_LEN = 40;

export const NOTES_ROOT = "notes";
export const NOTES_IDEAS_REL = "notes/ideas";
export const NOTES_INDEX_REL = "notes/index.md";
export const NOTES_OVERVIEW_REL = "notes/overview.md";

export const MATERIAL_KINDS = ["setting", "style", "world"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export type InspirePick =
  | { kind: "fail"; msg: string }
  | { kind: "run"; prompt: string };

function normRel(rel: string): string {
  return rel.replace(/\\/g, "/").replace(/^\.?\//, "");
}

function listMd(labRoot: string, dirRel: string): string[] {
  const dir = path.join(labRoot, dirRel);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => `${dirRel}/${f}`.replace(/\\/g, "/"));
}

/** Valid formal entry: `#` 标题行 + 非空正文，且全文 ≥ ENTRY_MIN_LEN */
export function isValidEntry(text: string): boolean {
  const t = text.trim();
  if (!t.startsWith("#") || t.length < ENTRY_MIN_LEN) return false;
  const nl = t.indexOf("\n");
  if (nl < 0) return false;
  return t.slice(nl + 1).trim().length > 0;
}

export function listFormalInspiration(labRoot: string): string[] {
  return listMd(labRoot, NOTES_IDEAS_REL);
}

export function listFormalMaterials(labRoot: string): string[] {
  return MATERIAL_KINDS.flatMap((k) => listMd(labRoot, `${NOTES_ROOT}/${k}`));
}

export function p1Ok(labRoot: string): boolean {
  const overviewPath = path.join(labRoot, NOTES_OVERVIEW_REL);
  if (!fs.existsSync(overviewPath) || !isValidEntry(fs.readFileSync(overviewPath, "utf8"))) {
    return false;
  }
  const insp = listFormalInspiration(labRoot).some((rel) =>
    isValidEntry(fs.readFileSync(path.join(labRoot, rel), "utf8")),
  );
  if (!insp) return false;
  return listFormalMaterials(labRoot).some((rel) =>
    isValidEntry(fs.readFileSync(path.join(labRoot, rel), "utf8")),
  );
}

const OVERVIEW_STUB = [
  "# 笔记总览",
  "",
  "## 故事核",
  "",
  "（待写）",
  "",
  "## 文风锚点",
  "",
  "（待写）",
  "",
  "## 不可妥协设定",
  "",
  "（待写）",
  "",
].join("\n");

export function scaffoldPrewrite(labRoot: string): void {
  const dirs = [NOTES_IDEAS_REL, ...MATERIAL_KINDS.map((k) => `${NOTES_ROOT}/${k}`)];
  for (const d of dirs) fs.mkdirSync(path.join(labRoot, d), { recursive: true });
  const indexPath = path.join(labRoot, NOTES_INDEX_REL);
  if (!fs.existsSync(indexPath)) fs.writeFileSync(indexPath, "# 索引\n\n（空）\n", "utf8");
  const overviewPath = path.join(labRoot, NOTES_OVERVIEW_REL);
  if (!fs.existsSync(overviewPath)) fs.writeFileSync(overviewPath, OVERVIEW_STUB, "utf8");
}
function firstHeading(text: string): string {
  const m = text.match(/^#\s+(.+)$/m);
  return m?.[1]?.trim() || "(无标题)";
}

function rebuildIndex(labRoot: string, indexRel: string, files: string[]): void {
  const lines = ["# 索引", ""];
  if (files.length === 0) {
    lines.push("（空）", "");
  } else {
    for (const rel of files) {
      const title = firstHeading(fs.readFileSync(path.join(labRoot, rel), "utf8"));
      lines.push(`- [[${rel}]] ${title}`);
    }
    lines.push("");
  }
  const abs = path.join(labRoot, indexRel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, lines.join("\n"), "utf8");
}

export function listFormalNotes(labRoot: string): string[] {
  return [...listFormalInspiration(labRoot), ...listFormalMaterials(labRoot)];
}

export function refreshIndexes(labRoot: string): void {
  rebuildIndex(labRoot, NOTES_INDEX_REL, listFormalNotes(labRoot));
}

export function step1IsDraftOrMissing(labRoot: string): boolean {
  const p = path.join(labRoot, STEP1_REL);
  if (!fs.existsSync(p)) return true;
  return fs.readFileSync(p, "utf8").includes(STEP1_DRAFT_MARKER);
}

export function promptForP1(): string {
  return [
    "执行 P1（开写前积累：notes/ 笔记库）。",
    "目标：有效 overview + ideas≥1 + 素材(setting|style|world)≥1（`#` 标题 + 非空正文，全文≥40 字）。",
    `- 总览：直接 write/edit ${NOTES_OVERVIEW_REL}（故事核 / 文风锚点 / 不可妥协设定）`,
    `- 点子：直接 write/edit ${NOTES_IDEAS_REL}/*.md`,
    `- 素材：直接 write/edit ${NOTES_ROOT}/{setting,style,world}/*.md`,
    "与用户讨论点子与参考；整理成 md 直接写入 notes/；修改就 edit 原文件。",
    "不要改 TODO.md。/next 用于催写/检查；未达标不会报门禁失败，也不会勾选 P1。",
    `${NOTES_INDEX_REL} 由编排层自动刷新；写完后 ls 并 read 复核。`,
  ].join("\n");
}

export function pickInspireStart(labRoot: string, relRaw: string): InspirePick {
  const rel = normRel(relRaw);
  if (!rel.startsWith(`${NOTES_IDEAS_REL}/`) || !rel.endsWith(".md")) {
    return { kind: "fail", msg: `须指定正式点子：${NOTES_IDEAS_REL}/<file>.md` };
  }
  const abs = path.join(labRoot, rel);
  if (!fs.existsSync(abs)) return { kind: "fail", msg: `找不到点子：${rel}` };
  if (!isValidEntry(fs.readFileSync(abs, "utf8"))) {
    return { kind: "fail", msg: `点子条目无效（需 # 标题且≥${ENTRY_MIN_LEN} 字）：${rel}` };
  }
  if (!step1IsDraftOrMissing(labRoot)) {
    return {
      kind: "fail",
      msg: `${STEP1_REL} 已是定稿；拒绝覆盖。可先备份/删除，或在文件中保留 ${STEP1_DRAFT_MARKER} 再试。`,
    };
  }

  const mats = listFormalMaterials(labRoot);
  const matHint =
    mats.length > 0
      ? `按需 skim ${NOTES_INDEX_REL} / ${NOTES_OVERVIEW_REL}，必要时 read 相关素材（设定/文风/世界观参考，勿整份搬进 step-01）。`
      : `可 skim ${NOTES_INDEX_REL} / ${NOTES_OVERVIEW_REL}（若有）。`;

  const prompt = [
    "从点子开写雪花 Step 1 候选（不勾选 TODO；S1 仍由 /next 门禁结算）。",
    `先 read ${rel}；${matHint}`,
    `写入 ${STEP1_REL}：`,
    `- 文件开头必须含标记：${STEP1_DRAFT_MARKER}`,
    "- 标题：# Step 1 · 一句话摘要",
    "- 正文：一句可扩写的故事核（中文），由该点子提炼/扩写而来",
    "写完后 read 复核。不要改 TODO.md，不要动 notes/ 正式条目。",
  ].join("\n");

  return { kind: "run", prompt };
}