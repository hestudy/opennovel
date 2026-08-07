import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatList, loadTodos, markDone, nextOpen } from "./todo-file.js";

const temps: string[] = [];

function tempTodo(body: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opennovel-todo-"));
  temps.push(dir);
  const file = path.join(dir, "TODO.md");
  fs.writeFileSync(file, body, "utf8");
  return file;
}

afterEach(() => {
  while (temps.length) {
    fs.rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe("todo-file", () => {
  it("loadTodos returns empty items for a file with no checklist rows", () => {
    const file = tempTodo("# TODO\n\njust text\n");
    expect(loadTodos(file).items).toEqual([]);
    expect(formatList(file)).toBe("(无任务)");
  });

  it("loadTodos treats [X] and [x] as done", () => {
    const file = tempTodo("- [ ] S1: open\n- [X] S2: upper\n- [x] S3: lower\n");
    const { items } = loadTodos(file);
    expect(items.map((t) => [t.id, t.done])).toEqual([
      ["S1", false],
      ["S2", true],
      ["S3", true],
    ]);
  });

  it("markDone checks the matching id and leaves other lines intact", () => {
    const file = tempTodo("# 清单\n\n- [ ] S1: first\n- [ ] S2: second\nnote\n");
    const updated = markDone(file, "S1");
    expect(updated?.done).toBe(true);
    const text = fs.readFileSync(file, "utf8");
    expect(text).toContain("- [x] S1: first");
    expect(text).toContain("- [ ] S2: second");
    expect(text).toContain("note");
    expect(text).toContain("# 清单");
  });

  it("markDone returns undefined for unknown id", () => {
    const file = tempTodo("- [ ] S1: first\n");
    expect(markDone(file, "S9")).toBeUndefined();
    expect(fs.readFileSync(file, "utf8")).toContain("- [ ] S1: first");
  });

  it("nextOpen returns the first unchecked item in file order", () => {
    const file = tempTodo("- [x] S1: done\n- [ ] S2: next\n- [ ] S3: later\n");
    expect(nextOpen(file)?.id).toBe("S2");
  });

  it("formatList renders done and open markers", () => {
    const file = tempTodo("- [x] S1: done\n- [ ] S2: open\n");
    expect(formatList(file)).toBe("[x] S1: done\n[ ] S2: open");
  });
});
