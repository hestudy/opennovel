/**
 * Pre-snowflake accumulation: inspiration + materials (P1 gate helpers).
 */
import * as fs from "node:fs";
import path from "node:path";

export const STEP1_REL = "novel/step-01-one-sentence.md";
export const STEP1_DRAFT_MARKER = "<!-- novel-draft -->";
export const ENTRY_MIN_LEN = 40;

export const INSPIRATION_IDEAS_REL = "inspiration/ideas";
export const INSPIRATION_INBOX_REL = "inspiration/_inbox";
export const INSPIRATION_INDEX_REL = "inspiration/index.md";

export const MATERIAL_KINDS = ["setting", "style", "world"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

const MATERIALS_ROOT = "materials";
const MATERIALS_INBOX = "materials/_inbox";
export const MATERIALS_INDEX_REL = "materials/index.md";

export type AcceptOk = { ok: true; from: string; to: string };
export type AcceptFail = { ok: false; msg: string };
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
  return listMd(labRoot, INSPIRATION_IDEAS_REL);
}

export function listFormalMaterials(labRoot: string): string[] {
  return MATERIAL_KINDS.flatMap((k) => listMd(labRoot, `${MATERIALS_ROOT}/${k}`));
}

export function p1Ok(labRoot: string): boolean {
  const insp = listFormalInspiration(labRoot).some((rel) =>
    isValidEntry(fs.readFileSync(path.join(labRoot, rel), "utf8")),
  );
  if (!insp) return false;
  return listFormalMaterials(labRoot).some((rel) =>
    isValidEntry(fs.readFileSync(path.join(labRoot, rel), "utf8")),
  );
}

export function scaffoldPrewrite(labRoot: string): void {
  const dirs = [
    INSPIRATION_IDEAS_REL,
    INSPIRATION_INBOX_REL,
    ...MATERIAL_KINDS.map((k) => `${MATERIALS_ROOT}/${k}`),
    ...MATERIAL_KINDS.map((k) => `${MATERIALS_INBOX}/${k}`),
  ];
  for (const d of dirs) fs.mkdirSync(path.join(labRoot, d), { recursive: true });
  for (const rel of [INSPIRATION_INDEX_REL, MATERIALS_INDEX_REL]) {
    const p = path.join(labRoot, rel);
    if (!fs.existsSync(p)) fs.writeFileSync(p, "# 索引\n\n（空）\n", "utf8");
  }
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

export function refreshIndexes(labRoot: string): void {
  rebuildIndex(labRoot, INSPIRATION_INDEX_REL, listFormalInspiration(labRoot));
  rebuildIndex(labRoot, MATERIALS_INDEX_REL, listFormalMaterials(labRoot));
}

/** Move inbox → formal; refresh indexes. */
export function acceptNote(labRoot: string, relRaw: string): AcceptOk | AcceptFail {
  const from = normRel(relRaw);
  const absFrom = path.join(labRoot, from);
  if (!fs.existsSync(absFrom) || !fs.statSync(absFrom).isFile()) {
    return { ok: false, msg: `找不到文件：${from}` };
  }
  if (!from.endsWith(".md")) return { ok: false, msg: "只接受 .md 文件" };

  let to: string;
  if (from.startsWith(`${INSPIRATION_INBOX_REL}/`)) {
    const base = path.posix.basename(from);
    to = `${INSPIRATION_IDEAS_REL}/${base}`;
  } else {
    const m = from.match(/^materials\/_inbox\/(setting|style|world)\/([^/]+\.md)$/);
    if (!m) {
      return {
        ok: false,
        msg: `路径须在 ${INSPIRATION_INBOX_REL}/ 或 ${MATERIALS_INBOX}/<setting|style|world>/`,
      };
    }
    to = `${MATERIALS_ROOT}/${m[1]}/${m[2]}`;
  }

  if (from === to) return { ok: false, msg: "已在正式目录" };
  const absTo = path.join(labRoot, to);
  if (fs.existsSync(absTo)) return { ok: false, msg: `目标已存在：${to}` };

  fs.mkdirSync(path.dirname(absTo), { recursive: true });
  fs.renameSync(absFrom, absTo);
  refreshIndexes(labRoot);
  return { ok: true, from, to };
}

export function step1IsDraftOrMissing(labRoot: string): boolean {
  const p = path.join(labRoot, STEP1_REL);
  if (!fs.existsSync(p)) return true;
  return fs.readFileSync(p, "utf8").includes(STEP1_DRAFT_MARKER);
}

export function promptForP1(): string {
  return [
    "执行 P1（开写前积累：灵感库 + 素材库）。",
    "目标：正式目录各至少 1 条有效条目（`#` 标题 + 非空正文，全文≥40 字）。",
    `- 灵感正式：${INSPIRATION_IDEAS_REL}/*.md（候选先写 ${INSPIRATION_INBOX_REL}/）`,
    `- 素材正式：${MATERIALS_ROOT}/{setting,style,world}/*.md（候选先写 ${MATERIALS_INBOX}/<类>/）`,
    "与用户讨论点子与参考；整理成 md 写入对应 _inbox。",
    "提醒用户用 /accept-note <path> 入库；你不要改 TODO.md，也不要擅自把 inbox 挪到正式目录。",
    "本阶段靠积累 + /accept-note 过门：/next 用于催写/检查，未入库不会报门禁失败，也不会勾选 P1。",
    `可维护 ${INSPIRATION_INDEX_REL} / ${MATERIALS_INDEX_REL} 列表（accept-note 也会刷新）。`,
    "写完后 ls 正式目录并 read 复核。",
  ].join("\n");
}

export function pickInspireStart(labRoot: string, relRaw: string): InspirePick {
  const rel = normRel(relRaw);
  if (!rel.startsWith(`${INSPIRATION_IDEAS_REL}/`) || !rel.endsWith(".md")) {
    return { kind: "fail", msg: `须指定正式灵感：${INSPIRATION_IDEAS_REL}/<file>.md` };
  }
  const abs = path.join(labRoot, rel);
  if (!fs.existsSync(abs)) return { kind: "fail", msg: `找不到灵感：${rel}` };
  if (!isValidEntry(fs.readFileSync(abs, "utf8"))) {
    return { kind: "fail", msg: `灵感条目无效（需 # 标题且≥${ENTRY_MIN_LEN} 字）：${rel}` };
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
      ? `按需 skim ${MATERIALS_INDEX_REL}，必要时 read 相关素材（设定/文风/世界观参考，勿整份搬进 step-01）。`
      : `可 skim ${MATERIALS_INDEX_REL}（若有）。`;

  const prompt = [
    "从灵感开写雪花 Step 1 候选（不勾选 TODO；S1 仍由 /next 门禁结算）。",
    `先 read ${rel}；${matHint}`,
    `写入 ${STEP1_REL}：`,
    `- 文件开头必须含标记：${STEP1_DRAFT_MARKER}`,
    "- 标题：# Step 1 · 一句话摘要",
    "- 正文：一句可扩写的故事核（中文），由该灵感提炼/扩写而来",
    "写完后 read 复核。不要改 TODO.md，不要动 inspiration/materials 正式条目。",
  ].join("\n");

  return { kind: "run", prompt };
}
