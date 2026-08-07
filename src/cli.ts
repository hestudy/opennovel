import { isLabReady, resolveLabRoot } from "./lab-paths.js";

export type CliOk = { ok: true; mode: "init" | "run"; labRoot: string };
export type CliErr = { ok: false; message: string };
export type CliResult = CliOk | CliErr;

export function parseCli(argv: string[], cwd: string): CliResult {
  if (argv[0] === "init") {
    return { ok: true, mode: "init", labRoot: resolveLabRoot(cwd, argv[1]) };
  }

  const labRoot = resolveLabRoot(cwd, argv[0]);
  if (!isLabReady(labRoot)) {
    return {
      ok: false,
      message: `工作区未初始化（缺少 TODO.md）：${labRoot}\n请先运行：npm start -- init`,
    };
  }
  return { ok: true, mode: "run", labRoot };
}
