import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import {
  parseStreamingJson,
  type AssistantMessage,
  type AssistantMessageEventStream,
  type Message,
  type TextContent,
  type ThinkingContent,
  type Tool,
  type ToolCall,
  type ToolResultMessage,
  type UserMessage,
} from "@earendil-works/pi-ai";
import { Toolbox, plainName } from "./toolbox.ts";
import { answerWith, keyOf, newWords, opening, spoken } from "./transcript.ts";

export type Setup = { command: string; model: string; effort?: string; prompt: string; tools: Tool[]; onKey?: () => void };
type Turn = { output: AssistantMessage; stream: AssistantMessageEventStream };
type Piece = { block: TextContent | ThinkingContent | ToolCall; json: string };
type Event = Record<string, any>;

const HEARD_WAIT_MS = 5000;
const live = new Set<ChildProcess>();
process.on("exit", () => { for (const child of live) child.kill("SIGKILL"); });

const SIGN_IN = "Claude Code isn't signed in. Open another terminal, run `claude auth login`, then send your message again.";

const BAD_KEY = "Claude Code is using an API key that Anthropic rejected. Fix or remove ANTHROPIC_API_KEY, restart Bob, and try again.";

function explain(reason: string) {
  if (/invalid (x-)?api[- ]key/i.test(reason)) return BAD_KEY;
  if (/not logged in|please run \/login|oauth token|authentication_failed/i.test(reason)) return SIGN_IN;
  return reason.trim() || "Claude Code stopped without saying why.";
}

export class ClaudeSession {
  private readonly toolbox: Toolbox;
  private readonly folder = mkdtempSync(join(tmpdir(), "bob-claude-"));
  private readonly backlog: Event[] = [];
  private readonly pieces = new Map<number, Piece>();
  private readonly streamed = new Set<string>();
  private readonly owed = new Set<string>();
  private readonly unheard = new Set<string>();
  private patience?: ReturnType<typeof setTimeout>;
  private known: string[] = [];
  private child?: ChildProcess;
  private turn?: Turn;
  private base = 0;
  private midMessage = false;
  private claimed = false;
  private stopReason = "";
  private problem = "";
  private complaints = "";
  closed = false;

  constructor(readonly setup: Setup) {
    this.toolbox = new Toolbox(setup.tools);
  }

  get busy() {
    return this.claimed || this.turn !== undefined;
  }

  suits(setup: Setup) {
    return !this.closed && setup.command === this.setup.command && setup.model === this.setup.model
      && setup.effort === this.setup.effort && setup.prompt === this.setup.prompt;
  }

  private unseen(messages: readonly Message[]) {
    const all = spoken(messages);
    if (all.length <= this.known.length) return undefined;
    if (this.known.some((key, index) => key !== keyOf(all[index]))) return undefined;
    const rest = all.slice(this.known.length);
    const results = rest.filter((message): message is ToolResultMessage => message.role === "toolResult");
    const words = rest.filter((message): message is UserMessage => message.role === "user");
    if (results.length + words.length !== rest.length) return undefined;
    if (results.length !== this.owed.size || results.some((result) => !this.owed.has(result.toolCallId))) return undefined;
    return { results, words, keys: rest.map(keyOf) };
  }

  follows(messages: readonly Message[]) {
    return this.unseen(messages) !== undefined;
  }

  async start(messages: readonly Message[], turn: Turn) {
    const { command, model, effort, prompt } = this.setup;
    this.claimed = true;
    const servers = await this.toolbox.open();
    if (this.closed) return;
    const promptFile = join(this.folder, "prompt.md");
    const serversFile = join(this.folder, "tools.json");
    writeFileSync(promptFile, prompt || "You are Bob, a patient tutor.", { mode: 0o600 });
    writeFileSync(serversFile, JSON.stringify(servers), { mode: 0o600 });
    const child = spawn(command, [
      "-p",
      "--input-format", "stream-json",
      "--output-format", "stream-json",
      "--include-partial-messages",
      "--replay-user-messages",
      "--verbose",
      "--model", model,
      ...(effort ? ["--effort", effort] : []),
      "--system-prompt-file", promptFile,
      "--mcp-config", serversFile,
      "--strict-mcp-config",
      "--tools", "",
      "--allowed-tools", "mcp__bob",
      "--permission-prompts", "none",
      "--setting-sources", "",
      "--disable-slash-commands",
      "--no-chrome",
      "--no-session-persistence",
    ], {
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        ENABLE_TOOL_SEARCH: "false",
        DISABLE_AUTO_COMPACT: "1",
        CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
        CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
        CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1",
        CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "0",
        CLAUDE_CODE_MAX_MCP_DESCRIPTION_LENGTH: "100000",
        MAX_MCP_OUTPUT_TOKENS: "150000",
      },
    });
    this.child = child;
    live.add(child);
    child.stdin!.on("error", () => {});
    child.stderr!.on("data", (data) => { this.complaints = (this.complaints + data).slice(-2000); });
    createInterface({ input: child.stdout! }).on("line", (line) => {
      try {
        this.receive(JSON.parse(line));
      } catch {
        this.complaints = `${this.complaints}\n${line}`.slice(-2000);
      }
    });
    child.on("error", (error) => this.receive({ type: "gone", reason: `Claude Code couldn't start: ${error.message}` }));
    child.on("close", () => {
      live.delete(child);
      this.receive({ type: "gone" });
    });
    const all = spoken(messages);
    this.known = all.map(keyOf);
    this.begin(turn);
    this.say(opening(all));
  }

  async carryOn(messages: readonly Message[], tools: Tool[], turn: Turn) {
    const { results, words, keys } = this.unseen(messages)!;
    this.claimed = true;
    await this.toolbox.update(tools);
    if (this.closed) return;
    this.known.push(...keys);
    this.begin(turn);
    if (words.length) this.say(newWords(words));
    for (const result of results) {
      this.owed.delete(result.toolCallId);
      this.toolbox.answer(result.toolCallId, answerWith(result));
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.turn = undefined;
    clearTimeout(this.patience);
    this.toolbox.close();
    this.child?.kill();
    rmSync(this.folder, { recursive: true, force: true });
  }

  private say(content: object[]) {
    const uuid = randomUUID();
    this.unheard.add(uuid);
    this.child?.stdin?.write(`${JSON.stringify({ type: "user", uuid, message: { role: "user", content } })}\n`);
  }

  private begin(turn: Turn) {
    this.claimed = false;
    this.turn = turn;
    this.base = 0;
    this.problem = "";
    this.pieces.clear();
    turn.stream.push({ type: "start", partial: turn.output });
    while (this.turn && this.backlog.length) this.handle(this.backlog.shift()!);
  }

  private receive(event: Event) {
    if (this.closed) return;
    if (this.turn && !this.backlog.length) this.handle(event);
    else this.backlog.push(event);
    if (event.type === "gone" && !this.turn) this.close();
  }

  private handle(event: Event) {
    if (event.parent_tool_use_id) return;
    if (event.type === "user") this.unheard.delete(event.uuid);
    if (event.type === "stream_event") clearTimeout(this.patience);
    if (event.type === "system" && event.subtype === "init" && event.apiKeySource && event.apiKeySource !== "none") this.setup.onKey?.();
    if (event.type === "stream_event") this.follow(event.event);
    else if (event.type === "assistant") this.whole(event);
    else if (event.type === "result") this.settle(event);
    else if (event.type === "gone") this.fail(event.reason ?? this.complaints);
  }

  private settle(event: Event) {
    if (event.is_error || event.subtype !== "success") {
      this.fail(this.problem || event.result || event.errors?.join("\n") || "");
      return;
    }
    const done = () => { if (this.turn) this.finish(this.stopReason === "max_tokens" ? "length" : "stop"); };
    clearTimeout(this.patience);
    if (this.unheard.size) this.patience = setTimeout(done, HEARD_WAIT_MS);
    else done();
  }

  private follow(event: Event) {
    const { output, stream } = this.turn!;
    if (event.type === "message_start") {
      if (this.midMessage) output.content.length = this.base;
      this.midMessage = true;
      this.base = output.content.length;
      this.pieces.clear();
      this.streamed.add(event.message.id);
      output.responseId = event.message.id;
      output.responseModel = event.message.model;
      this.count(event.message.usage);
      return;
    }
    if (event.type === "content_block_start") {
      this.open(event.index, event.content_block);
      return;
    }
    if (event.type === "content_block_delta") {
      const piece = this.pieces.get(event.index);
      if (!piece) return;
      const contentIndex = output.content.indexOf(piece.block);
      const { delta } = event;
      if (delta.type === "text_delta" && piece.block.type === "text") {
        piece.block.text += delta.text;
        stream.push({ type: "text_delta", contentIndex, delta: delta.text, partial: output });
      } else if (delta.type === "thinking_delta" && piece.block.type === "thinking") {
        piece.block.thinking += delta.thinking;
        stream.push({ type: "thinking_delta", contentIndex, delta: delta.thinking, partial: output });
      } else if (delta.type === "input_json_delta" && piece.block.type === "toolCall") {
        piece.json += delta.partial_json;
        piece.block.arguments = parseStreamingJson(piece.json);
        stream.push({ type: "toolcall_delta", contentIndex, delta: delta.partial_json, partial: output });
      }
      return;
    }
    if (event.type === "content_block_stop") {
      this.shut(event.index);
      return;
    }
    if (event.type === "message_delta") {
      this.stopReason = event.delta?.stop_reason ?? "";
      this.count(event.usage);
      return;
    }
    if (event.type === "message_stop") {
      this.midMessage = false;
      if (this.stopReason === "tool_use") this.finish("toolUse");
    }
  }

  private open(index: number, block: Event) {
    const { output, stream } = this.turn!;
    const contentIndex = output.content.length;
    if (block.type === "text") {
      const piece = { type: "text" as const, text: block.text ?? "" };
      output.content.push(piece);
      this.pieces.set(index, { block: piece, json: "" });
      stream.push({ type: "text_start", contentIndex, partial: output });
    } else if (block.type === "thinking") {
      const piece = { type: "thinking" as const, thinking: block.thinking ?? "" };
      output.content.push(piece);
      this.pieces.set(index, { block: piece, json: "" });
      stream.push({ type: "thinking_start", contentIndex, partial: output });
    } else if (block.type === "tool_use") {
      const piece = { type: "toolCall" as const, id: block.id, name: plainName(block.name), arguments: block.input ?? {} };
      output.content.push(piece);
      this.pieces.set(index, { block: piece, json: "" });
      stream.push({ type: "toolcall_start", contentIndex, partial: output });
    }
  }

  private shut(index: number) {
    const { output, stream } = this.turn!;
    const piece = this.pieces.get(index);
    if (!piece) return;
    this.pieces.delete(index);
    const { block } = piece;
    const contentIndex = output.content.indexOf(block);
    if (block.type === "text") stream.push({ type: "text_end", contentIndex, content: block.text, partial: output });
    else if (block.type === "thinking") stream.push({ type: "thinking_end", contentIndex, content: block.thinking, partial: output });
    else {
      if (piece.json) block.arguments = parseStreamingJson(piece.json);
      stream.push({ type: "toolcall_end", contentIndex, toolCall: block, partial: output });
    }
  }

  private whole(event: Event) {
    const { message, error } = event;
    if (error || message.model === "<synthetic>") {
      this.problem = message.content.map((block: Event) => block.text ?? "").join("\n") || error;
      return;
    }
    if (this.streamed.has(message.id)) return;
    const { output } = this.turn!;
    if (this.midMessage) {
      output.content.length = this.base;
      this.midMessage = false;
    }
    output.responseId = message.id;
    output.responseModel = message.model;
    this.count(message.usage);
    this.pieces.clear();
    message.content.forEach((block: Event, index: number) => {
      this.open(index, block);
      this.shut(index);
    });
    if (message.content.some((block: Event) => block.type === "tool_use")) this.finish("toolUse");
  }

  private count(usage?: Event) {
    if (!usage) return;
    const { usage: total } = this.turn!.output;
    total.input = usage.input_tokens ?? total.input;
    total.output = usage.output_tokens ?? total.output;
    total.cacheRead = usage.cache_read_input_tokens ?? total.cacheRead;
    total.cacheWrite = usage.cache_creation_input_tokens ?? total.cacheWrite;
    total.totalTokens = total.input + total.output + total.cacheRead + total.cacheWrite;
  }

  private finish(reason: "stop" | "length" | "toolUse") {
    clearTimeout(this.patience);
    if (reason !== "toolUse") this.unheard.clear();
    const { output, stream } = this.turn!;
    this.turn = undefined;
    output.stopReason = reason;
    for (const block of output.content) if (block.type === "toolCall") this.owed.add(block.id);
    this.known.push(keyOf(output));
    stream.push({ type: "done", reason, message: output });
    stream.end();
  }

  private fail(reason: string) {
    const { output, stream } = this.turn!;
    this.turn = undefined;
    output.stopReason = "error";
    output.errorMessage = explain(reason);
    stream.push({ type: "error", reason: "error", error: output });
    stream.end();
    this.close();
  }
}
