import { execFile } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { BorderedLoader, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  createAssistantMessageEventStream,
  createProvider,
  getCurrentSystemPrompt,
  getCurrentTools,
  type ApiKeyAuth,
  type AssistantMessage,
  type Model,
  type SimpleStreamOptions,
  type TranscriptContext,
} from "@earendil-works/pi-ai";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";
import { ClaudeSession, type Setup } from "./session.ts";

const ID = "claude-code";
const MODELS = [["sonnet", "Claude Sonnet"], ["opus", "Claude Opus"], ["haiku", "Claude Haiku"]] as const;
const PLAN_TOKEN = "sk-ant-oat";
const INSTALL = "Claude Code isn't installed. Get it from https://claude.com/claude-code, then type /login and pick Claude.";
const SIGN_IN = "Claude Code isn't signed in. Open another terminal, run `claude auth login`, then type /claude again.";
const WAITING = "Claude Code is opening your browser. Finish signing in there and come back. If nothing opens, press esc and run `claude auth login` in another terminal.";

function findClaude() {
  const file = process.platform === "win32" ? "claude.exe" : "claude";
  const folders = [...(process.env.PATH ?? "").split(delimiter).filter(Boolean), join(homedir(), ".local", "bin")];
  for (const path of [process.env.BOB_CLAUDE_PATH, ...folders.map((folder) => join(folder, file))]) {
    if (!path) continue;
    try {
      accessSync(path, constants.X_OK);
      if (statSync(path).isFile()) return path;
    } catch {
      continue;
    }
  }
  return undefined;
}

const signedIn = (command: string) => new Promise<boolean>((resolve) => {
  execFile(command, ["auth", "status"], { timeout: 15_000 }, (_error, stdout) => {
    try {
      resolve(JSON.parse(stdout).loggedIn === true);
    } catch {
      resolve(false);
    }
  });
});

const runSignIn = (command: string, signal: AbortSignal) => new Promise<void>((resolve) => {
  execFile(command, ["auth", "login"], { signal }, () => resolve()).stdin?.end();
});

async function signInWithClaudeCode(command: string, ctx: ExtensionContext, closing: AbortSignal) {
  if (ctx.mode !== "tui") return "failed";
  const finished = await ctx.ui.custom<boolean>((tui, theme, _keys, done) => {
    const loader = new BorderedLoader(tui, theme, WAITING);
    loader.onAbort = () => done(false);
    void runSignIn(command, AbortSignal.any([loader.signal, closing])).then(() => done(true));
    return loader;
  }, { blocked: { kind: "auth", message: "Sign in to Claude Code" } });
  if (!finished) return "cancelled";
  return (await signedIn(command)) ? "done" : "failed";
}

function withoutPlanLogin(apiKey: ApiKeyAuth): ApiKeyAuth {
  return {
    ...apiKey,
    login: async (interaction) => {
      const credential = await apiKey.login!(interaction);
      if (credential.key?.trim().startsWith(PLAN_TOKEN)) {
        throw new Error("That is a Claude plan token, not an API key. Type /login and pick Claude to use your plan through Claude Code.");
      }
      return credential;
    },
    resolve: async (input) => {
      const result = await apiKey.resolve({
        ...input,
        ctx: { ...input.ctx, fileExists: (path) => input.ctx.fileExists(path), env: async (name) => (name === "ANTHROPIC_OAUTH_TOKEN" ? undefined : input.ctx.env(name)) },
      });
      return JSON.stringify(result?.auth ?? {}).includes(PLAN_TOKEN) ? undefined : result;
    },
  };
}

export default function (pi: ExtensionAPI) {
  const sessions = new Map<string, ClaudeSession>();
  let current: ExtensionContext | undefined;
  let warned = false;
  const closing = new AbortController();

  const onKey = () => {
    if (warned) return;
    warned = true;
    if (current?.hasUI) current.ui.notify("Claude Code is using an API key, so this is billed to that key and not to your Claude plan.", "warning");
  };

  function stream(model: Model<any>, context: TranscriptContext, options?: SimpleStreamOptions) {
    const events = createAssistantMessageEventStream();
    const output: AssistantMessage = {
      role: "assistant",
      content: [],
      api: model.api,
      provider: model.provider,
      model: model.id,
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      stopReason: "pending",
      timestamp: Date.now(),
    };
    const stop = (reason: "aborted" | "error", message: string) => {
      output.stopReason = reason;
      output.errorMessage = message;
      events.push({ type: "error", reason, error: output });
      events.end();
    };
    const command = findClaude();
    if (!command) {
      stop("error", INSTALL);
      return events;
    }
    if (options?.signal?.aborted) {
      stop("aborted", "Stopped");
      return events;
    }

    const tools = getCurrentTools(context.messages);
    const setup: Setup = { command, model: model.id, effort: options?.reasoning, prompt: getCurrentSystemPrompt(context.messages), tools, onKey };
    const place = options?.sessionId ?? "";
    const turn = { output, stream: events };
    const existing = sessions.get(place);
    const separate = !tools.length || existing?.busy === true;
    let session: ClaudeSession;
    let work: Promise<void>;
    if (!separate && existing?.suits(setup) && existing.follows(context.messages)) {
      session = existing;
      work = session.carryOn(context.messages, tools, turn);
    } else {
      session = new ClaudeSession(setup);
      if (!separate) {
        existing?.close();
        sessions.set(place, session);
      }
      work = session.start(context.messages, turn);
    }

    const abort = () => {
      session.close();
      stop("aborted", "Stopped");
    };
    options?.signal?.addEventListener("abort", abort, { once: true });
    work.catch((error) => {
      session.close();
      stop("error", (error as Error).message);
    });
    void events.result().finally(() => {
      options?.signal?.removeEventListener("abort", abort);
      if (separate) session.close();
    });
    return events;
  }

  pi.registerProvider(createProvider({
    id: ID,
    name: "Claude Code",
    baseUrl: "http://localhost",
    auth: {
      apiKey: {
        name: "your own Claude Code",
        resolve: async () => (findClaude() ? { auth: {}, source: "Claude Code" } : undefined),
      },
    },
    models: MODELS.map(([id, name]) => ({
      id,
      name,
      api: ID,
      provider: ID,
      baseUrl: "http://localhost",
      reasoning: true,
      thinkingLevelMap: { off: null, minimal: null, low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max" },
      input: ["text", "image"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 200_000,
      maxTokens: 32_000,
    })),
    api: { stream, streamSimple: stream },
  }));

  const anthropic = builtinProviders().find((provider) => provider.id === "anthropic");
  if (anthropic?.auth.apiKey) pi.registerProvider({ ...anthropic, auth: { apiKey: withoutPlanLogin(anthropic.auth.apiKey) } });

  pi.registerCommand("claude", {
    description: "Use your Claude plan through your own Claude Code",
    handler: async (_args, ctx) => {
      const command = findClaude();
      if (!command) {
        ctx.ui.notify(INSTALL, "warning");
        return;
      }
      if (!(await signedIn(command))) {
        const result = await signInWithClaudeCode(command, ctx, closing.signal);
        if (result === "failed") ctx.ui.notify(SIGN_IN, "warning");
        if (result !== "done") return;
      }
      await ctx.modelRegistry.refresh({ providers: [ID], allowNetwork: false });
      if (ctx.model?.provider === ID) {
        ctx.ui.notify(`Already using ${ctx.model.name}. Type /model to pick another one.`, "info");
        return;
      }
      const model = ctx.modelRegistry.find(ID, MODELS[0][0]);
      if (model && (await pi.setModel(model))) ctx.ui.notify(`Now using ${model.name} through your Claude Code. Type /model to pick another one.`, "info");
    },
  });

  pi.on("session_start", (_event, ctx) => { current = ctx; });
  pi.on("session_shutdown", () => {
    current = undefined;
    closing.abort();
    for (const session of sessions.values()) session.close();
    sessions.clear();
  });
}
