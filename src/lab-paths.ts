import * as fs from "node:fs";
import path from "node:path";
import { scaffoldPrewrite } from "./prewrite.js";

export function resolveLabRoot(cwd: string, arg?: string): string {
  return path.resolve(cwd, arg ?? ".");
}

export function isLabReady(labRoot: string): boolean {
  return fs.existsSync(path.join(labRoot, "TODO.md"));
}

export function initLab(labRoot: string, templateTodoPath: string): void {
  const todoPath = path.join(labRoot, "TODO.md");
  if (fs.existsSync(todoPath)) {
    throw new Error(`已存在 TODO.md，拒绝覆盖：${todoPath}`);
  }
  fs.mkdirSync(labRoot, { recursive: true });
  fs.mkdirSync(path.join(labRoot, "novel"), { recursive: true });
  fs.mkdirSync(path.join(labRoot, "wiki"), { recursive: true });
  scaffoldPrewrite(labRoot);
  fs.copyFileSync(templateTodoPath, todoPath);
}
