/**
 * Worldbook child session — isolated createAgentSession.
 */
import { stdout as output } from "node:process";
import path from "node:path";
import {
  createAgentSession,
  DefaultResourceLoader,
  getAgentDir,
  SessionManager,
  type AgentSession,
} from "@earendil-works/pi-coding-agent";

function lastAssistantText(session: AgentSession): string {
  for (let i = session.messages.length - 1; i >= 0; i--) {
    const m = session.messages[i] as { role?: string; content?: unknown };
    if (m.role !== "assistant") continue;
    if (typeof m.content === "string") return m.content;
    if (Array.isArray(m.content)) {
      return m.content
        .map((p) => (typeof p === "object" && p && "text" in p ? String((p as { text: string }).text) : ""))
        .join("");
    }
  }
  return "";
}

export async function runWorldbookSubagent(labRoot: string, task: string): Promise<string> {
  const sessionsDir = path.join(labRoot, ".sessions-worldbook");
  const loader = new DefaultResourceLoader({
    cwd: labRoot,
    agentDir: getAgentDir(),
    systemPromptOverride: () =>
      [
        "你是世界书管理员（worldbook subagent）。",
        "只维护 wiki/；novel/ 只读禁止修改；不写正文。",
        "回报：短摘要 + 改动文件列表。[[维基链接]]。中文。",
      ].join("\n"),
    appendSystemPromptOverride: () => [],
  });
  await loader.reload();

  const { session } = await createAgentSession({
    cwd: labRoot,
    resourceLoader: loader,
    tools: ["read", "write", "ls"],
    sessionManager: SessionManager.create(labRoot, sessionsDir),
  });
  session.sessionManager.appendSessionInfo("skeleton-worldbook");

  const unsub = session.subscribe((event) => {
    if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
      output.write(event.assistantMessageEvent.delta);
    }
    if (event.type === "tool_execution_start") {
      console.log(`\n[worldbook:tool] ${event.toolName}`);
    }
  });

  try {
    console.log("\n=== worldbook subagent ===\n");
    await session.prompt(task);
    console.log("\n=== worldbook done ===\n");
    return lastAssistantText(session).trim().slice(0, 1200);
  } finally {
    unsub();
    session.dispose();
  }
}
