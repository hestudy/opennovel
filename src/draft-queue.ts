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
