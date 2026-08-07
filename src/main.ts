/**
 * OpenNovel — Pi InteractiveMode TUI + novel slash commands.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type CreateAgentSessionRuntimeFactory,
  createAgentSessionFromServices,
  createAgentSessionRuntime,
  createAgentSessionServices,
  getAgentDir,
  InteractiveMode,
  SessionManager,
} from "@earendil-works/pi-coding-agent";
import { createNovelExtension } from "./novel-ext.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const agentDir = getAgentDir();
const novelExt = createNovelExtension(projectRoot);

const createRuntime: CreateAgentSessionRuntimeFactory = async ({
  cwd,
  sessionManager,
  sessionStartEvent,
}) => {
  const services = await createAgentSessionServices({
    cwd,
    agentDir,
    resourceLoaderOptions: {
      extensionFactories: [novelExt],
    },
  });
  return {
    ...(await createAgentSessionFromServices({
      services,
      sessionManager,
      sessionStartEvent,
      tools: ["read", "write", "ls"],
    })),
    services,
    diagnostics: services.diagnostics,
  };
};

const runtime = await createAgentSessionRuntime(createRuntime, {
  cwd: projectRoot,
  agentDir,
  sessionManager: SessionManager.create(projectRoot, path.join(projectRoot, ".sessions-writer")),
});

for (const d of runtime.diagnostics) {
  if (d.type === "error") console.error("[runtime]", d.message);
  else if (d.type === "warning") console.warn("[runtime]", d.message);
}

console.log("小说 Agent · TUI（InteractiveMode）");
console.log("小说命令: /nstatus /next /run-all /draft-next /draft-all [N]");
console.log("         /merge-chapters [complete|partial] /rewrite-draft <n> /draft-bad <n>");
console.log("内置: /tree 等（回跳用 TUI，不必自写 readline）");
console.log("");

const mode = new InteractiveMode(runtime, {
  modelFallbackMessage: runtime.modelFallbackMessage,
});
await mode.run();
