/**
 * Minimal fake ExtensionAPI / command context for novel-ext tests.
 * Only covers methods novel-ext actually calls.
 */
import { vi, type Mock } from "vitest";
import type {
  ExtensionAPI,
  ExtensionCommandContext,
  ExtensionHandler,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";

export type FakeCommand = {
  description?: string;
  getArgumentCompletions?: (prefix: string) => unknown;
  handler: (args: string, ctx: ExtensionCommandContext) => Promise<void>;
};

export type FakeTool = {
  name: string;
  definition: ToolDefinition;
  execute: ToolDefinition["execute"];
};

export type FakePi = {
  commands: Map<string, FakeCommand>;
  tools: Map<string, FakeTool>;
  eventHandlers: Map<string, ExtensionHandler<unknown, unknown>[]>;
  sendUserMessage: Mock;
  sendMessage: Mock;
  setLabel: Mock;
  on: Mock;
  registerCommand: Mock;
  registerTool: Mock;
  asApi(): ExtensionAPI;
};

export type FakeCmdCtxOptions = {
  idle?: boolean;
  /** Override idle check (e.g. mutable flag for send→busy→idle races). */
  isIdle?: () => boolean;
  waitForIdle?: () => Promise<void>;
  leafId?: string | null;
};

export type FakeCmdCtx = {
  ui: {
    notify: Mock;
    setWidget: Mock;
    setStatus: Mock;
  };
  isIdle: Mock;
  waitForIdle: Mock;
  sessionManager: {
    getLeafId: Mock;
  };
  asCtx(): ExtensionCommandContext;
};

export function createFakePi(): FakePi {
  const commands = new Map<string, FakeCommand>();
  const tools = new Map<string, FakeTool>();
  const eventHandlers = new Map<string, ExtensionHandler<unknown, unknown>[]>();

  const sendUserMessage = vi.fn();
  const sendMessage = vi.fn();
  const setLabel = vi.fn();

  const on = vi.fn((event: string, handler: ExtensionHandler<unknown, unknown>) => {
    const list = eventHandlers.get(event) ?? [];
    list.push(handler);
    eventHandlers.set(event, list);
  });

  const registerCommand = vi.fn((name: string, options: FakeCommand) => {
    commands.set(name, options);
  });

  const registerTool = vi.fn((definition: ToolDefinition) => {
    tools.set(definition.name, {
      name: definition.name,
      definition,
      execute: definition.execute.bind(definition),
    });
  });

  return {
    commands,
    tools,
    eventHandlers,
    sendUserMessage,
    sendMessage,
    setLabel,
    on,
    registerCommand,
    registerTool,
    asApi() {
      return {
        on,
        registerCommand,
        registerTool,
        sendUserMessage,
        sendMessage,
        setLabel,
      } as unknown as ExtensionAPI;
    },
  };
}

export function createFakeCmdCtx(opts: FakeCmdCtxOptions = {}): FakeCmdCtx {
  const idleDefault = opts.idle ?? true;
  const waitForIdle = opts.waitForIdle ?? (async () => {});
  const leafId = opts.leafId === undefined ? "leaf-1" : opts.leafId;

  const ui = {
    notify: vi.fn(),
    setWidget: vi.fn(),
    setStatus: vi.fn(),
  };
  const isIdle = opts.isIdle ? vi.fn(opts.isIdle) : vi.fn(() => idleDefault);
  const waitForIdleMock = vi.fn(waitForIdle);
  const getLeafId = vi.fn(() => leafId);

  return {
    ui,
    isIdle,
    waitForIdle: waitForIdleMock,
    sessionManager: { getLeafId },
    asCtx() {
      return {
        ui,
        isIdle,
        waitForIdle: waitForIdleMock,
        sessionManager: { getLeafId },
      } as unknown as ExtensionCommandContext;
    },
  };
}
