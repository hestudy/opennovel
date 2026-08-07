import * as fs from "node:fs";

export type TodoItem = {
  id: string;
  text: string;
  done: boolean;
  lineIndex: number;
};

const ITEM_RE = /^(\s*-\s*\[)([ xX])(\]\s*)([A-Za-z0-9_-]+)(:\s*)(.*)$/;

export function loadTodos(filePath: string): { lines: string[]; items: TodoItem[] } {
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  const items: TodoItem[] = [];
  lines.forEach((line, lineIndex) => {
    const m = line.match(ITEM_RE);
    if (!m) return;
    items.push({
      id: m[4],
      text: m[6].trim(),
      done: m[2].toLowerCase() === "x",
      lineIndex,
    });
  });
  return { lines, items };
}

export function saveTodos(filePath: string, lines: string[]): void {
  fs.writeFileSync(filePath, lines.join("\n").replace(/\n?$/, "\n"), "utf8");
}

export function markDone(filePath: string, id: string): TodoItem | undefined {
  const { lines, items } = loadTodos(filePath);
  const item = items.find((t) => t.id === id);
  if (!item) return undefined;
  const m = lines[item.lineIndex].match(ITEM_RE);
  if (!m) return undefined;
  lines[item.lineIndex] = `${m[1]}x${m[3]}${m[4]}${m[5]}${m[6]}`;
  saveTodos(filePath, lines);
  return { ...item, done: true };
}

export function nextOpen(filePath: string): TodoItem | undefined {
  return loadTodos(filePath).items.find((t) => !t.done);
}

export function formatList(filePath: string): string {
  const { items } = loadTodos(filePath);
  if (!items.length) return "(无任务)";
  return items.map((t) => `${t.done ? "[x]" : "[ ]"} ${t.id}: ${t.text}`).join("\n");
}
