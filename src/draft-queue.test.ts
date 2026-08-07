import { describe, expect, it } from "vitest";
import {
  hitDraftCap,
  nextDraftNum,
  parseDraftAllLimit,
  parseDraftSceneNums,
  parsePlanSceneNums,
  parseSceneArg,
  sceneFileRel,
} from "./draft-queue.js";

describe("draft-queue", () => {
  it("nextDraftNum returns first missing planned scene", () => {
    expect(nextDraftNum([1, 2, 3, 4], [1, 2])).toBe(3);
  });

  it("nextDraftNum returns undefined when all planned scenes exist", () => {
    expect(nextDraftNum([1, 2], [1, 2])).toBeUndefined();
  });

  it("parsePlanSceneNums keeps heading order", () => {
    expect(parsePlanSceneNums("## 场景1\nx\n## 场景3\ny\n## 场景2\nz")).toEqual([1, 3, 2]);
  });

  it("parseDraftSceneNums extracts scene numbers from paths", () => {
    expect(parseDraftSceneNums(["novel/draft/scene-01.md", "scene-03.md"])).toEqual([1, 3]);
  });

  it("sceneFileRel zero-pads scene numbers", () => {
    expect(sceneFileRel("novel/draft", 3)).toBe("novel/draft/scene-03.md");
  });

  it("parseSceneArg accepts bare and scene-NN forms", () => {
    expect(parseSceneArg("3")).toBe(3);
    expect(parseSceneArg("scene-03.md")).toBe(3);
    expect(parseSceneArg("x")).toBeUndefined();
  });

  it("parseDraftAllLimit treats empty as no cap and rejects bad input", () => {
    expect(parseDraftAllLimit("")).toBeUndefined();
    expect(parseDraftAllLimit("2")).toBe(2);
    expect(parseDraftAllLimit("0")).toBeNull();
    expect(parseDraftAllLimit("x")).toBeNull();
  });

  it("hitDraftCap respects optional max", () => {
    expect(hitDraftCap(2, 2)).toBe(true);
    expect(hitDraftCap(1, 2)).toBe(false);
    expect(hitDraftCap(9, undefined)).toBe(false);
  });
});
