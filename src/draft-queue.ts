/**
 * Next missing draft scene number.
 * planned = scene nums from Step 9; have = nums already in novel/draft/.
 */
export function nextDraftNum(planned: number[], have: Iterable<number>): number | undefined {
  const done = new Set(have);
  const ordered = [...new Set(planned)].filter((n) => n > 0).sort((a, b) => a - b);
  for (const n of ordered) {
    if (!done.has(n)) return n;
  }
  return undefined;
}

export function parsePlanSceneNums(text: string): number[] {
  const nums: number[] = [];
  for (const m of text.matchAll(/^##\s*场景\s*(\d+)/gm)) {
    nums.push(Number(m[1]));
  }
  return nums;
}

export function parseDraftSceneNums(filenames: string[]): number[] {
  const nums: number[] = [];
  for (const f of filenames) {
    const m = f.match(/(?:^|\/)scene-(\d+)\.md$/i);
    if (m) nums.push(Number(m[1]));
  }
  return nums;
}

export function sceneFileRel(draftDirRel: string, n: number): string {
  return `${draftDirRel}/scene-${String(n).padStart(2, "0")}.md`;
}

/** "3" | "03" | "scene-03" | "scene-03.md" → 3 */
export function parseSceneArg(raw: string): number | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  const m = s.match(/^(?:scene-)?(\d+)(?:\.md)?$/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n > 0 ? n : undefined;
}

/**
 * /draft-all [N] → limit.
 * "" → undefined (no cap); "3" → 3; bad → null (caller prints usage).
 */
export function parseDraftAllLimit(raw: string): number | undefined | null {
  const s = raw.trim();
  if (!s) return undefined;
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 ? n : null;
}

/** Should this round stop because wrote already hit optional max? */
export function hitDraftCap(wrote: number, max: number | undefined): boolean {
  return max !== undefined && wrote >= max;
}

// --- self-check: npm run check ---
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = nextDraftNum([1, 2, 3, 4], [1, 2]);
  const b = nextDraftNum([1, 2], [1, 2]);
  const c = parsePlanSceneNums("## 场景1\nx\n## 场景3\ny\n## 场景2\nz");
  const d = parseDraftSceneNums(["novel/draft/scene-01.md", "scene-03.md"]);
  console.assert(a === 3, `expected 3 got ${a}`);
  console.assert(b === undefined, `expected undefined got ${b}`);
  console.assert(JSON.stringify(c) === "[1,3,2]", `plan parse ${c}`);
  console.assert(JSON.stringify(d) === "[1,3]", `draft parse ${d}`);
  console.assert(sceneFileRel("novel/draft", 3) === "novel/draft/scene-03.md");
  console.assert(parseSceneArg("3") === 3);
  console.assert(parseSceneArg("scene-03.md") === 3);
  console.assert(parseSceneArg("x") === undefined);
  console.assert(parseDraftAllLimit("") === undefined);
  console.assert(parseDraftAllLimit("2") === 2);
  console.assert(parseDraftAllLimit("0") === null);
  console.assert(parseDraftAllLimit("x") === null);
  console.assert(hitDraftCap(2, 2) === true);
  console.assert(hitDraftCap(1, 2) === false);
  console.assert(hitDraftCap(9, undefined) === false);
  console.log("draft-queue self-check ok");
}
