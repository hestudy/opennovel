/**
 * Novel pipeline helpers (no session / no TUI).
 */
import * as fs from "node:fs";
import path from "node:path";
import {
  parseMergeMode,
  parseSceneChapters,
  planChapterMerges,
  renderChapterMarkdown,
  selectMergePlans,
  type MergeMode,
} from "./chapter-merge.js";
import {
  hitDraftCap,
  nextDraftNum,
  parseDraftAllLimit,
  parseDraftSceneNums,
  parsePlanSceneNums,
  parseSceneArg,
  sceneFileRel,
} from "./draft-queue.js";
import { formatList, loadTodos, markDone, nextOpen } from "./todo-file.js";
import {
  listFormalInspiration,
  listFormalMaterials,
  NOTES_INDEX_REL,
  NOTES_OVERVIEW_REL,
  NOTES_ROOT,
  p1Ok,
  pickInspireStart,
  promptForP1,
  refreshIndexes,
  STEP1_REL,
} from "./prewrite.js";

export type { MergeMode };
export { parseMergeMode, parseDraftAllLimit, parseSceneArg, hitDraftCap, nextDraftNum, sceneFileRel };

export function createPipeline(labRoot: string) {

// labRoot injected
const todoPath = path.join(labRoot, "TODO.md");
const step1Rel = STEP1_REL;
const step2Rel = "novel/step-02-one-paragraph.md";
const step4Rel = "novel/step-04-one-page-synopsis.md";
const step6Rel = "novel/step-06-four-page-synopsis.md";
const step8Rel = "novel/step-08-scene-list.md";
const step9Rel = "novel/step-09-scene-plans.md";
const draftDirRel = "novel/draft";
const chaptersDirRel = "novel/chapters";
const charactersDirRel = "novel/characters";
const synopsesDirRel = "novel/character-synopses";
const biblesDirRel = "novel/character-bibles";
const wikiIndexRel = "wiki/index.md";
const INDEX_MAX = 4000;
const BIBLE_HEADINGS = ["## 外貌", "## 背景", "## 动机", "## 目标", "## 全书转变"];

function listMd(dirRel: string): string[] {
  const dir = path.join(labRoot, dirRel);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => path.join(dirRel, f).replace(/\\/g, "/"));
}

function listCharacterSheets(): string[] {
  return listMd(charactersDirRel);
}

/** ponytail: heading count ≥4 is enough gate; upgrade = parse disaster endings */
function step4Ok(): boolean {
  const p = path.join(labRoot, step4Rel);
  if (!fs.existsSync(p)) return false;
  const text = fs.readFileSync(p, "utf8");
  const headings = text.match(/^##\s+/gm) ?? [];
  return headings.length >= 4 && text.trim().length >= 200;
}

/** ≥2 POV files; each has title + body ≥150 chars */
function step5Ok(): boolean {
  const files = listMd(synopsesDirRel);
  if (files.length < 2) return false;
  return files.every((rel) => {
    const text = fs.readFileSync(path.join(labRoot, rel), "utf8").trim();
    return text.startsWith("#") && text.length >= 150;
  });
}

/** ≥4 page sections; body longer than Step4 gate */
function step6Ok(): boolean {
  const p = path.join(labRoot, step6Rel);
  if (!fs.existsSync(p)) return false;
  const text = fs.readFileSync(p, "utf8");
  const pages = text.match(/^##\s+/gm) ?? [];
  return pages.length >= 4 && text.trim().length >= 800;
}

/** ≥2 bible files; required headings + length ≥300 */
function step7Ok(): boolean {
  const files = listMd(biblesDirRel);
  if (files.length < 2) return false;
  return files.every((rel) => {
    const text = fs.readFileSync(path.join(labRoot, rel), "utf8");
    if (!text.trim().startsWith("#") || text.trim().length < 300) return false;
    return BIBLE_HEADINGS.every((h) => text.includes(h));
  });
}

/** markdown table with ≥8 numbered scene rows */
function step8Ok(): boolean {
  const p = path.join(labRoot, step8Rel);
  if (!fs.existsSync(p)) return false;
  const text = fs.readFileSync(p, "utf8");
  const rows = text.match(/^\|\s*\d+\s*\|/gm) ?? [];
  return rows.length >= 8 && text.includes("| POV |") && text.includes("| 场景摘要 |");
}

/** ≥8 ## 场景N sections; longer than scene-list sketch */
function step9Ok(): boolean {
  const p = path.join(labRoot, step9Rel);
  if (!fs.existsSync(p)) return false;
  const text = fs.readFileSync(p, "utf8");
  const scenes = text.match(/^##\s*场景\s*\d+/gm) ?? [];
  return scenes.length >= 8 && text.trim().length >= 1500;
}

/** ≥2 draft scene files; each prose ≥400 chars */
function step10Ok(): boolean {
  const files = listMd(draftDirRel);
  if (files.length < 2) return false;
  return files.every((rel) => {
    const text = fs.readFileSync(path.join(labRoot, rel), "utf8").trim();
    return text.startsWith("#") && text.length >= 400;
  });
}

function plannedNums(): number[] {
  const p = path.join(labRoot, step9Rel);
  if (!fs.existsSync(p)) return [];
  return parsePlanSceneNums(fs.readFileSync(p, "utf8"));
}

function haveDraftNums(): number[] {
  return parseDraftSceneNums(listMd(draftDirRel));
}

function draftSceneOk(n: number): boolean {
  const rel = sceneFileRel(draftDirRel, n);
  const p = path.join(labRoot, rel);
  if (!fs.existsSync(p)) return false;
  const text = fs.readFileSync(p, "utf8").trim();
  return text.startsWith("#") && text.length >= 400;
}

function promptForDraft(n: number): string {
  const rel = sceneFileRel(draftDirRel, n);
  return [
    `续写初稿：场景${n}（Snowflake Step 10：一场接一场）。`,
    `先 read ${step9Rel} 中「场景${n}」节（可对照 ${step8Rel}）。`,
    `可选 skim 已有 ${draftDirRel}/ 以保持语气连贯，但不要重写已有场。`,
    `写入 ${rel}：`,
    `- 标题：# 初稿 · 场景${n}`,
    `- 真正的叙事正文（中文），不是提纲；≥400 字`,
    `- 落实该场冲突；初稿允许丑`,
    "写完后 read 复核。不要改 TODO.md。",
  ].join("\n");
}

/** 故意写砸：练 rewind → rewrite-draft */
function promptDraftBad(n: number): string {
  const rel = sceneFileRel(draftDirRel, n);
  return [
    `练习用：把 ${rel} 故意改成另一套故事（与场景计划冲突也没关系）。`,
    `标题仍用：# 初稿 · 场景${n}（坏版）`,
    "正文 ≥400 字，中文。写完 read 复核。不要改 TODO.md。",
  ].join("\n");
}

/** 按当前会话上下文重写指定场（rewind 后同步磁盘） */
function promptRewriteDraft(n: number): string {
  const rel = sceneFileRel(draftDirRel, n);
  return [
    `回滚改稿：按【当前对话上下文】重写 ${rel}。`,
    `先 read ${step9Rel} 中「场景${n}」；以回跳后的设定为准，不要沿用磁盘上的坏版措辞。`,
    `覆盖写入 ${rel}：`,
    `- 标题：# 初稿 · 场景${n}`,
    `- 叙事正文（中文）≥400 字；落实该场冲突`,
    "写完后 read 复核。不要改 TODO.md。",
  ].join("\n");
}

function exists(rel: string) {
  return fs.existsSync(path.join(labRoot, rel));
}

const INGEST = [
  "ingest：",
  `read ${step1Rel}、${step2Rel}、${step4Rel}、${step6Rel}、${step8Rel}`,
  `skim ${step9Rel}；ls ${draftDirRel}/（初稿只记文件列表，勿全文抄入 wiki）`,
  `ls/read ${charactersDirRel}/、${synopsesDirRel}/、${biblesDirRel}/ 下所有 md`,
  `可选 skim ${NOTES_INDEX_REL} / ${NOTES_OVERVIEW_REL} 与相关 ${NOTES_ROOT}/ 条目作参考；写入 wiki 的须是书内 canon，禁止把笔记原文整份搬进 wiki`,
  "更新 wiki/overview.md；为每个主要角色建/更新 wiki/entities/*.md",
  "更新 wiki/index.md，追加 wiki/log.md",
  "禁止改 novel/；最后列改动文件",
].join("\n");

const PROMPT_S3 = [
  "执行雪花 Step 3（角色摘要表）。",
  `先 read ${step1Rel} 与 ${step2Rel}。`,
  `在 ${charactersDirRel}/ 为至少 2 个主要角色各写一个 md 文件（文件名用拼音或英文 slug）。`,
  "每个文件必须含以下标题（Ingermanson Step 3）：",
  "# 角色：<姓名>",
  "## 一句故事线",
  "## 动机（抽象欲望）",
  "## 目标（具体想得到什么）",
  "## 冲突（什么挡住目标）",
  "## 顿悟 / 转变",
  "## 一段故事线",
  "写完后 ls 该目录并 read 复核。不要改 TODO.md。",
].join("\n");

const PROMPT_S4 = [
  "执行雪花 Step 4（一页情节提纲）。",
  `先 read ${step2Rel}；可选 read ${charactersDirRel}/ 保持角色一致。`,
  `把 Step 2 段落里的每一句扩成一个完整段落，写入 ${step4Rel}。`,
  "结构要求（Ingermanson）：",
  "- 文件标题：# Step 4 · 一页情节提纲",
  "- 用 ## 段落1 / ## 段落2 / … 分节（至少 4 节）",
  "- 除最后一节外，每一节必须以灾难或重大恶化收尾",
  "- 最后一节写清全书结局",
  "- 中文；总长约一页（可略超）",
  "写完后 read 复核。不要改 TODO.md。",
].join("\n");

const PROMPT_S5 = [
  "执行雪花 Step 5（角色视角提纲 / character synopses）。",
  `先 read ${step4Rel}，并 ls/read ${charactersDirRel}/。`,
  "注意：Step 5 ≠ Step 3。Step 3 是七项摘要表；Step 5 是从该角色视角用叙事讲完整故事。",
  `在 ${synopsesDirRel}/ 为至少 2 个主要角色各写一个 md（slug 可与角色表同名）。`,
  "每个文件要求（Ingermanson Step 5）：",
  "# 视角提纲：<姓名>",
  "## 故事（该角色视角）",
  "- 用第三人称或第一人称均可，但必须从该角色所知/所求来写",
  "- 覆盖设定→冲突升级→结局；约一页（正文 ≥150 字）",
  "- 可与 Step4 情节一致，但焦点是「这个角色经历了什么、学到什么」",
  "写完后 ls 该目录并 read 复核。不要改 TODO.md。",
].join("\n");

const PROMPT_S6 = [
  "执行雪花 Step 6（四页情节提纲）。",
  `先 read ${step4Rel}；可选 read ${synopsesDirRel}/ 保持角色线一致。`,
  `把 Step 4 的每一段扩成约一「页」的正文，写入 ${step6Rel}。`,
  "结构要求（Ingermanson）：",
  "- 文件标题：# Step 6 · 四页情节提纲",
  "- 用 ## 第1页 / ## 第2页 / … 分节（至少 4 节，对应 Step4 各段）",
  "- 每页展开因果与决策，不要只重复 Step4 原句",
  "- 中文；总长明显长于 Step4（门禁约 ≥800 字）",
  "写完后 read 复核。不要改 TODO.md。",
].join("\n");

const PROMPT_S7 = [
  "执行雪花 Step 7（角色圣经 / character charts）。",
  `先 ls/read ${charactersDirRel}/；可选 read ${synopsesDirRel}/ 与 ${step6Rel}。`,
  "注意：Step 7 是 Step 3 的扩写，不是再写视角提纲（那是 Step 5）。",
  `在 ${biblesDirRel}/ 为至少 2 个主要角色各写一个 md（slug 可与角色表同名）。`,
  "每个文件必须含（可增项，但下列标题不可缺）：",
  "# 角色圣经：<姓名>",
  "## 外貌",
  "## 背景",
  "## 动机",
  "## 目标",
  "## 全书转变",
  "可选：生日/年龄、习惯、关系、口头禅等。",
  "最重要：写清到结局时此人如何改变。中文；每文件正文 ≥300 字。",
  "写完后 ls 该目录并 read 复核。不要改 TODO.md。",
].join("\n");

const PROMPT_S8 = [
  "执行雪花 Step 8（场景表 / scene list）。",
  `先 read ${step6Rel}；可选 skim ${biblesDirRel}/。`,
  `从四页提纲拆出全书场景列表，写入 ${step8Rel}（Markdown 表格，代替电子表格）。`,
  "要求（Ingermanson Step 8）：",
  "- 文件标题：# Step 8 · 场景表",
  "- 表头必须含：| # | POV | 地点 | 场景摘要 | 章 |",
  "- 至少 8 行场景（编号从 1 起）；每行一句摘要，点明冲突",
  "- POV 填视角角色名；章 可先估章节号",
  "- 中文；不要写正文段落，只要表",
  "写完后 read 复核。不要改 TODO.md。",
].join("\n");

const PROMPT_S9 = [
  "执行雪花 Step 9（场景叙事计划 / scene plans）。官方标为可选，本课必修以练流水线。",
  `先 read ${step8Rel}。`,
  `把场景表每一行扩成多段叙事描述，写入 ${step9Rel}。`,
  "要求（Ingermanson Step 9）：",
  "- 文件标题：# Step 9 · 场景叙事计划",
  "- 用 ## 场景1 / ## 场景2 / … 分节（至少 8 节，与场景表编号对应）",
  "- 每节多段：场景推进 + 核心冲突；可写一两句对白草稿",
  "- 若发现无冲突：在该节注明「缺冲突」并补上冲突，或写明建议删场",
  "- 这是计划/原型，不是定稿正文；中文；总长明显长于场景表（门禁约 ≥1500 字）",
  "写完后 read 复核。不要改 TODO.md。",
].join("\n");

const PROMPT_S10 = [
  "执行雪花 Step 10（初稿 / first draft）。",
  `先 read ${step9Rel} 中「场景1」「场景2」两节（可对照 ${step8Rel}）。`,
  `在 ${draftDirRel}/ 写入至少两场正文初稿：scene-01.md、scene-02.md。`,
  "要求（Ingermanson Step 10，本课缩小范围以便跑通）：",
  "- 每文件标题：# 初稿 · 场景N",
  "- 写真正的叙事正文（中文），不是提纲；每场 ≥400 字",
  "- 落实该场冲突；可保留粗糙处（初稿允许丑）",
  "- 不要一次写完全书；本任务只需前两场。更多场次可 /chat 续写",
  "写完后 ls 并 read 复核。不要改 TODO.md。",
].join("\n");

function promptFor(id: string): string | undefined {
  switch (id) {
    case "P1":
      return promptForP1();
    case "S1":
      return [
        `写雪花 Step1 到 ${step1Rel}（write+read）。标题：# Step 1 · 一句话摘要`,
        `可先 skim ${NOTES_INDEX_REL} / ${NOTES_OVERVIEW_REL}；按需 read 相关 ${NOTES_ROOT}/ 条目，勿全量抄入。`,
      ].join("\n");
    case "S2":
      return `先 read ${step1Rel}，写 Step2 五句结构到 ${step2Rel}（write+read）`;
    case "S3":
      return PROMPT_S3;
    case "S4":
      return PROMPT_S4;
    case "S5":
      return PROMPT_S5;
    case "S6":
      return PROMPT_S6;
    case "S7":
      return PROMPT_S7;
    case "S8":
      return PROMPT_S8;
    case "S9":
      return PROMPT_S9;
    case "S10":
      return PROMPT_S10;
    case "Q1":
      return "read wiki/index.md 与相关实体页。回答：主角动机、目标、冲突各是什么？带 [[链接]]。不改文件。";
    default:
      return undefined;
  }
}

function verify(id: string): boolean {
  if (id === "P1") return p1Ok(labRoot);
  if (id === "S1") return exists(step1Rel);
  if (id === "S2") return exists(step2Rel);
  if (id === "S3") return listCharacterSheets().length >= 2;
  if (id === "S4") return step4Ok();
  if (id === "S5") return step5Ok();
  if (id === "S6") return step6Ok();
  if (id === "S7") return step7Ok();
  if (id === "S8") return step8Ok();
  if (id === "S9") return step9Ok();
  if (id === "S10") return step10Ok();
  if (id === "W1") return exists("wiki/overview.md");
  if (id === "Q1") return true;
  return false;
}

  function statusSummary(): string {
    const { items } = loadTodos(todoPath);
    const done = items.filter((t) => t.done).length;
    const next = nextOpen(todoPath);
    const head = next ? `下一 ${next.id}` : "全部完成";
    const have = haveDraftNums().length;
    const planned = plannedNums().length;
    return `${head} · todo ${done}/${items.length} · draft ${have}/${planned}`;
  }

  function statusLines(): string[] {
    const sheets = listCharacterSheets();
    const synopses = listMd(synopsesDirRel);
    const insp = listFormalInspiration(labRoot);
    const mats = listFormalMaterials(labRoot);
    const lines: string[] = ["状态:", formatList(todoPath)];
    lines.push(
      `  ${p1Ok(labRoot) ? "OK" : "--"} P1 notes ideas(${insp.length}) materials(${mats.length})`,
    );
    lines.push(`  ${exists(step1Rel) ? "OK" : "--"} ${step1Rel}`);
    lines.push(`  ${exists(step2Rel) ? "OK" : "--"} ${step2Rel}`);
    lines.push(`  ${sheets.length >= 2 ? "OK" : "--"} ${charactersDirRel}/ (${sheets.length} md)`);
    lines.push(`  ${step4Ok() ? "OK" : "--"} ${step4Rel}`);
    lines.push(`  ${step5Ok() ? "OK" : "--"} ${synopsesDirRel}/ (${synopses.length} md)`);
    lines.push(`  ${step6Ok() ? "OK" : "--"} ${step6Rel}`);
    const bibles = listMd(biblesDirRel);
    lines.push(`  ${step7Ok() ? "OK" : "--"} ${biblesDirRel}/ (${bibles.length} md)`);
    for (const b of bibles) lines.push(`      - ${b}`);
    lines.push(`  ${step8Ok() ? "OK" : "--"} ${step8Rel}`);
    lines.push(`  ${step9Ok() ? "OK" : "--"} ${step9Rel}`);
    const drafts = listMd(draftDirRel);
    const planned = plannedNums();
    const have = haveDraftNums();
    const nextN = nextDraftNum(planned, have);
    lines.push(`  ${step10Ok() ? "OK" : "--"} ${draftDirRel}/ (${have.length}/${planned.length || "?"} 场)`);
    for (const d of drafts) lines.push(`      - ${d}`);
    lines.push(`  下一场续写: ${nextN ?? "(齐)"}`);
    const chapters = listMd(chaptersDirRel);
    lines.push(`  ${chapters.length ? "OK" : "--"} ${chaptersDirRel}/ (${chapters.length} md)`);
    for (const c of chapters) lines.push(`      - ${c}`);
    lines.push(`  ${exists("wiki/overview.md") ? "OK" : "--"} wiki/overview.md`);
    return lines;
  }

  function mergeChapters(mode: MergeMode): string[] {
    const log: string[] = [];
    if (!step8Ok()) return ["缺合格 Step8 场景表（需含「章」列），无法合并。"];
    const text = fs.readFileSync(path.join(labRoot, step8Rel), "utf8");
    const rows = parseSceneChapters(text);
    if (rows.length === 0) return ["Step8 未能解析出场景↔章。检查表头是否含 # 与 章。"];
    const plans = planChapterMerges(rows, haveDraftNums(), chaptersDirRel);
    if (plans.length === 0) return ["没有可合并的章（需至少一场 draft 落在某章）。"];
    const { write, skipped } = selectMergePlans(plans, mode);
    log.push(`merge-chapters mode=${mode}`);
    for (const plan of skipped) {
      log.push(
        `跳过 第${plan.chapter}章：缺场 ${plan.missing.join(",")}（已有 ${plan.present.join(",") || "无"}）`,
      );
    }
    if (write.length === 0) {
      log.push("没有完整章可导出。先 /draft-next 或 /draft-all 补齐该章缺场。");
      return log;
    }
    fs.mkdirSync(path.join(labRoot, chaptersDirRel), { recursive: true });
    for (const plan of write) {
      const parts = plan.present.map((n) => {
        const rel = sceneFileRel(draftDirRel, n);
        const body = fs.readFileSync(path.join(labRoot, rel), "utf8");
        return { scene: n, body };
      });
      const md = renderChapterMarkdown(plan.chapter, parts, plan.missing);
      fs.writeFileSync(path.join(labRoot, plan.outRel), md, "utf8");
      log.push(`写 ${plan.outRel} ← 场景 ${plan.present.join(",")}`);
    }
    return log;
  }

  function pickDraftNext():
    | { kind: "fail"; msg: string }
    | { kind: "done"; msg: string }
    | { kind: "run"; n: number; prompt: string } {
    if (!step9Ok()) return { kind: "fail", msg: "缺合格 Step9 场景计划，无法续写。" };
    const n = nextDraftNum(plannedNums(), haveDraftNums());
    if (n === undefined) return { kind: "done", msg: "计划内场景已全部有初稿。" };
    return { kind: "run", n, prompt: promptForDraft(n) };
  }

  return {
    labRoot,
    todoPath,
    draftDirRel,
    INDEX_MAX,
    wikiIndexRel,
    notesIndexRel: NOTES_INDEX_REL,
    notesOverviewRel: NOTES_OVERVIEW_REL,
    INGEST,
    statusSummary,
    statusLines,
    nextOpen: () => nextOpen(todoPath),
    markDone: (id: string) => markDone(todoPath, id),
    promptFor,
    verify,
    pickDraftNext,
    pickInspireStart: (rel: string) => pickInspireStart(labRoot, rel),
    refreshNotesIndex: () => refreshIndexes(labRoot),
    draftSceneOk,
    promptDraftBad,
    promptRewriteDraft,
    mergeChapters,
    step8Ok,
    step9Ok,
    step10Ok,
    exists,
    step1Ok: () => exists(step1Rel),
  };
}

