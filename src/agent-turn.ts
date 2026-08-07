/**
 * Wait for a fire-and-forget agent turn to finish.
 *
 * Pi ExtensionAPI.sendUserMessage does not await the prompt. waitForIdle()
 * returns immediately when already idle — so callers must wait until the agent
 * leaves idle, then waitForIdle again.
 */
export type TurnWaitCtx = {
  isIdle(): boolean;
  waitForIdle(): Promise<void>;
};

export type AwaitAgentTurnOpts = {
  /** Max time to wait for agent to become busy after send. Default 15000. */
  startTimeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

export type AwaitAgentTurnResult = "ok" | "never-started";

export async function awaitAgentTurn(
  ctx: TurnWaitCtx,
  opts: AwaitAgentTurnOpts = {},
): Promise<AwaitAgentTurnResult> {
  const startTimeoutMs = opts.startTimeoutMs ?? 15_000;
  const pollMs = opts.pollMs ?? 25;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  const deadline = Date.now() + startTimeoutMs;
  while (ctx.isIdle() && Date.now() < deadline) {
    await sleep(pollMs);
  }
  if (ctx.isIdle()) return "never-started";
  await ctx.waitForIdle();
  return "ok";
}
