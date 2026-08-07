import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseCli } from "./cli.js";

const temps: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opennovel-cli-"));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  while (temps.length) {
    fs.rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe("parseCli", () => {
  it("init with no path uses cwd", () => {
    const cwd = tempDir();
    expect(parseCli(["init"], cwd)).toEqual({
      ok: true,
      mode: "init",
      labRoot: path.resolve(cwd),
    });
  });

  it("init with relative path resolves against cwd", () => {
    const cwd = tempDir();
    expect(parseCli(["init", "./book"], cwd)).toEqual({
      ok: true,
      mode: "init",
      labRoot: path.resolve(cwd, "book"),
    });
  });

  it("empty argv runs when lab is ready", () => {
    const cwd = tempDir();
    fs.writeFileSync(path.join(cwd, "TODO.md"), "- [ ] S1: x\n", "utf8");
    expect(parseCli([], cwd)).toEqual({
      ok: true,
      mode: "run",
      labRoot: path.resolve(cwd),
    });
  });

  it("empty argv errors when lab is not ready", () => {
    const cwd = tempDir();
    const result = parseCli([], cwd);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/init/i);
    }
  });
});
