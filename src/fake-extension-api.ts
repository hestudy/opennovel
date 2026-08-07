/**
 * Minimal fake ExtensionAPI / command context for novel-ext tests.
 * Only covers methods novel-ext actually calls.
 */
import { vi, type Mock } from "vitest";
import type {
  ExtensionAPI,
  ExtensionCommandContext,
  ExtensionHandler,
} from "@earendil-works/pi-coding-agent";

export type FakeCommand = {
  description?: string;
  getArgumentCompletions?: (prefix: string) => unknown;
  handler: (args: string, ctx: ExtensionCommandContext) => Promise<void>;
};

export type FakePi = {
  commands: Map<string, FakeCommand>;
  eventHandlers: Map<string, ExtensionHandler<unknown, unknown>[]>;
  sendUserMessage: Mock;
  setLabel: Mock;
  on: Mock;
  registerCommand: Mock;
  asApi(): ExtensionAPI;
};

export type FakeCmdCtxOptions = {
  idle?: boolean;
  waitForIdle?: () => Promise<void>;
  leafId?: string | null;
};

export type FakeCmdCtx = {
  ui: {
    notify: Mock;
    setWidget: Mock;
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
  const eventHandlers = new Map<string, ExtensionHandler<unknown, unknown>[]>();

  const sendUserMessage = vi.fn();
  const setLabel = vi.fn();

  const on = vi.fn((event: string, handler: ExtensionHandler<unknown, unknown>) => {
    const list = eventHandlers.get(event) ?? [];
    list.push(handler);
    eventHandlers.set(event, list);
  });

  const registerCommand = vi.fn((name: string, options: FakeCommand) => {
    commands.set(name, options);
  });

  return {
    commands,
    eventHandlers,
    sendUserMessage,
    setLabel,
    on,
    registerCommand,
    asApi() {
      return {
        on,
        registerCommand,
        sendUserMessage,
        setLabel,
      } as unknown as ExtensionAPI;
    },
  };
}

export function createFakeCmdCtx(opts: FakeCmdCtxOptions = {}): FakeCmdCtx {
  const idle = opts.idle ?? true;
  const waitForIdle = opts.waitForIdle ?? (async () => {});
  const leafId = opts.leafId === undefined ? "leaf-1" : opts.leafId;

  const ui = {
    notify: vi.fn(),
    setWidget: vi.fn(),
  };
  const isIdle = vi.fn(() => idle);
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
