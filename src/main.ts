/**
 * OpenNovel — Pi InteractiveMode TUI + novel slash commands.
 */
import * as fs from "node:fs";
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
import { parseCli } from "./cli.js";
import { initLab } from "./lab-paths.js";
import { createNovelExtension } from "./novel-ext.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const agentDir = getAgentDir();
const writerPromptPath = path.join(packageRoot, "prompts/writer.md");
const templateTodoPath = path.join(packageRoot, "templates/TODO.md");

function loadWriterPrompt(): string {
  if (!fs.existsSync(writerPromptPath)) {
    throw new Error(`缺少主笔提示：${writerPromptPath}`);
  }
  return fs.readFileSync(writerPromptPath, "utf8");
}

const cli = parseCli(process.argv.slice(2), process.cwd());
if (!cli.ok) {
  console.error(cli.message);
  process.exit(1);
}

const labRoot = cli.labRoot;

if (cli.mode === "init") {
  try {
    initLab(labRoot, templateTodoPath);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
  console.log(`已初始化小说工作区：${labRoot}`);
  console.log("包含 TODO.md、novel/、wiki/、inspiration/、materials/");
  process.exit(0);
}

const novelExt = createNovelExtension(labRoot);

const createRuntime: CreateAgentSessionRuntimeFactory = async ({
  cwd,
  sessionManager,
  sessionStartEvent,
}) => {
  const writerPrompt = loadWriterPrompt();
  const services = await createAgentSessionServices({
    cwd,
    agentDir,
    resourceLoaderOptions: {
      extensionFactories: [novelExt],
      appendSystemPromptOverride: (base) => [...base, writerPrompt],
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
  cwd: labRoot,
  agentDir,
  sessionManager: SessionManager.create(labRoot, path.join(labRoot, ".sessions-writer")),
});

for (const d of runtime.diagnostics) {
  if (d.type === "error") console.error("[runtime]", d.message);
  else if (d.type === "warning") console.warn("[runtime]", d.message);
}

console.log(`小说 Agent · TUI（工作区 ${labRoot}）`);
console.log("小说命令: /nstatus /next /run-all /draft-next /draft-all [N]");
console.log("         /merge-chapters [complete|partial] /rewrite-draft <n> /draft-bad <n>");
console.log("内置: /tree 等（回跳用 TUI，不必自写 readline）");
console.log("");

const mode = new InteractiveMode(runtime, {
  modelFallbackMessage: runtime.modelFallbackMessage,
});
await mode.run();
