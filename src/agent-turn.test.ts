import { describe, expect, it, vi } from "vitest";
import { awaitAgentTurn } from "./agent-turn.js";

describe("awaitAgentTurn", () => {
  it("returns never-started if agent stays idle past timeout", async () => {
    const result = await awaitAgentTurn(
      { isIdle: () => true, waitForIdle: async () => {} },
      { startTimeoutMs: 30, pollMs: 5, sleep: async () => {} },
    );
    expect(result).toBe("never-started");
  });

  it("waits until busy then waitForIdle", async () => {
    let idle = true;
    let waited = false;
    const ticks = { n: 0 };
    const result = await awaitAgentTurn(
      {
        isIdle: () => idle,
        waitForIdle: async () => {
          waited = true;
          idle = true;
        },
      },
      {
        startTimeoutMs: 1000,
        pollMs: 1,
        sleep: async () => {
          ticks.n++;
          if (ticks.n >= 2) idle = false;
        },
      },
    );
    expect(result).toBe("ok");
    expect(waited).toBe(true);
  });

  it("skips poll when already busy", async () => {
    const waitForIdle = vi.fn(async () => {});
    const result = await awaitAgentTurn(
      { isIdle: () => false, waitForIdle },
      { startTimeoutMs: 1000, pollMs: 5 },
    );
    expect(result).toBe("ok");
    expect(waitForIdle).toHaveBeenCalledOnce();
  });
});
