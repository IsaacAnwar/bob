import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { ImageContent, TextContent, Tool } from "@earendil-works/pi-ai";

type Answer = { content: (TextContent | ImageContent)[]; isError: boolean };
type Request = { id?: string | number; method: string; params?: Record<string, any> };

const NAME = "bob";
const PREFIX = `mcp__${NAME}__`;
const RESULT_LIMIT = 500_000;
const CALL_LIMIT_MS = 24 * 60 * 60 * 1000;
const REFRESH_WAIT_MS = 2000;

export const plainName = (name: string) => (name.startsWith(PREFIX) ? name.slice(PREFIX.length) : name);

function describe(tool: Tool) {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: { type: "object", ...JSON.parse(JSON.stringify(tool.parameters)) },
    _meta: { "anthropic/maxResultSizeChars": RESULT_LIMIT },
  };
}

export class Toolbox {
  private readonly secret = randomBytes(24).toString("hex");
  private readonly answers = new Map<string, Answer>();
  private readonly waiting = new Map<string, (answer: Answer) => void>();
  private readonly listeners = new Set<ServerResponse>();
  private readonly server = createServer((request, response) => void this.serve(request, response));
  private tools: ReturnType<typeof describe>[];
  private signature: string;
  private onListed?: () => void;

  constructor(tools: Tool[]) {
    this.tools = tools.map(describe);
    this.signature = JSON.stringify(this.tools);
    this.server.requestTimeout = 0;
    this.server.on("clientError", (_error, socket) => socket.destroy());
  }

  async open() {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(0, "127.0.0.1", resolve);
    });
    this.server.unref();
    const { port } = this.server.address() as AddressInfo;
    return {
      mcpServers: {
        [NAME]: {
          type: "http",
          url: `http://127.0.0.1:${port}/mcp`,
          headers: { Authorization: `Bearer ${this.secret}` },
          timeout: CALL_LIMIT_MS,
          alwaysLoad: true,
        },
      },
    };
  }

  close() {
    for (const listener of this.listeners) listener.destroy();
    this.server.close();
    this.server.closeAllConnections();
  }

  async update(tools: Tool[]) {
    const next = tools.map(describe);
    const signature = JSON.stringify(next);
    if (signature === this.signature) return;
    this.tools = next;
    this.signature = signature;
    if (!this.listeners.size) return;
    const listed = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, REFRESH_WAIT_MS);
      this.onListed = () => {
        clearTimeout(timer);
        setTimeout(resolve, 50);
      };
    });
    for (const listener of this.listeners) {
      listener.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/tools/list_changed" })}\n\n`);
    }
    await listed;
    this.onListed = undefined;
  }

  answer(id: string, answer: Answer) {
    const reply = this.waiting.get(id);
    if (!reply) {
      this.answers.set(id, answer);
      return;
    }
    this.waiting.delete(id);
    reply(answer);
  }

  private take(id: string) {
    const ready = this.answers.get(id);
    if (ready) {
      this.answers.delete(id);
      return Promise.resolve(ready);
    }
    return new Promise<Answer>((resolve) => this.waiting.set(id, resolve));
  }

  private async handle({ method, params }: Request) {
    if (method === "initialize") {
      return {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: NAME, version: "1.0.0" },
      };
    }
    if (method === "ping") return {};
    if (method === "tools/list") {
      this.onListed?.();
      return { tools: this.tools };
    }
    if (method === "tools/call") {
      const id = params?._meta?.["claudecode/toolUseId"];
      if (typeof id !== "string") throw new Error("This version of Claude Code can't use Bob's tools. Update it with: claude update");
      const { content, isError } = await this.take(id);
      return {
        content: content.map((block) => (block.type === "text"
          ? { type: "text", text: block.text }
          : { type: "image", data: block.data, mimeType: block.mimeType })),
        isError,
      };
    }
    return undefined;
  }

  private async serve(request: IncomingMessage, response: ServerResponse) {
    if (request.headers.authorization !== `Bearer ${this.secret}`) {
      response.writeHead(403).end();
      return;
    }
    if (request.method === "GET") {
      response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      response.flushHeaders();
      this.listeners.add(response);
      response.on("close", () => this.listeners.delete(response));
      return;
    }
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    const chunks: Buffer[] = [];
    let message: Request;
    try {
      for await (const chunk of request) chunks.push(chunk as Buffer);
      message = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      if (!response.destroyed) response.writeHead(400).end();
      return;
    }
    if (message.id === undefined) {
      response.writeHead(202).end();
      return;
    }
    const send = (body: object) => {
      if (response.destroyed) return;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, ...body }));
    };
    try {
      const result = await this.handle(message);
      send(result ? { result } : { error: { code: -32601, message: "Method not found" } });
    } catch (error) {
      send({ error: { code: -32603, message: (error as Error).message } });
    }
  }
}
