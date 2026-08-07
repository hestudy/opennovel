import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { initLab, isLabReady, resolveLabRoot } from "./lab-paths.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateTodo = path.join(packageRoot, "templates/TODO.md");

const temps: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opennovel-lab-"));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  while (temps.length) {
    fs.rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe("lab-paths", () => {
  it("resolveLabRoot defaults to absolute cwd", () => {
    const cwd = tempDir();
    expect(resolveLabRoot(cwd)).toBe(path.resolve(cwd));
  });

  it("resolveLabRoot resolves relative arg against cwd", () => {
    const cwd = tempDir();
    expect(resolveLabRoot(cwd, "./book")).toBe(path.resolve(cwd, "book"));
  });

  it("isLabReady is false without TODO.md", () => {
    expect(isLabReady(tempDir())).toBe(false);
  });

  it("isLabReady is true when TODO.md exists", () => {
    const lab = tempDir();
    fs.writeFileSync(path.join(lab, "TODO.md"), "- [ ] S1: x\n", "utf8");
    expect(isLabReady(lab)).toBe(true);
  });

  it("initLab writes TODO.md with P1/S1 and scaffolds novel/wiki/notes", () => {
    const lab = tempDir();
    initLab(lab, templateTodo);
    const todo = fs.readFileSync(path.join(lab, "TODO.md"), "utf8");
    expect(todo).toContain("P1:");
    expect(todo).toContain("S1:");
    expect(fs.statSync(path.join(lab, "novel")).isDirectory()).toBe(true);
    expect(fs.statSync(path.join(lab, "wiki")).isDirectory()).toBe(true);
    expect(fs.statSync(path.join(lab, "notes/ideas")).isDirectory()).toBe(true);
    expect(fs.statSync(path.join(lab, "notes/setting")).isDirectory()).toBe(true);
    expect(fs.statSync(path.join(lab, "notes/style")).isDirectory()).toBe(true);
    expect(fs.statSync(path.join(lab, "notes/world")).isDirectory()).toBe(true);
    expect(fs.existsSync(path.join(lab, "notes/_inbox"))).toBe(false);
    expect(fs.existsSync(path.join(lab, "notes/index.md"))).toBe(true);
    const overview = fs.readFileSync(path.join(lab, "notes/overview.md"), "utf8");
    expect(overview).toContain("#");
    expect(overview).toMatch(/故事核|文风|不可妥协/);
    expect(fs.existsSync(path.join(lab, "inspiration"))).toBe(false);
    expect(fs.existsSync(path.join(lab, "materials"))).toBe(false);
  });

  it("initLab refuses to overwrite existing TODO.md", () => {
    const lab = tempDir();
    fs.writeFileSync(path.join(lab, "TODO.md"), "keep-me\n", "utf8");
    expect(() => initLab(lab, templateTodo)).toThrow(/TODO\.md/);
    expect(fs.readFileSync(path.join(lab, "TODO.md"), "utf8")).toBe("keep-me\n");
  });
});
