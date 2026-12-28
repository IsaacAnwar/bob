import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { isSlug, listPages, pagesFolder } from "../skills/notebook/scripts/build.mjs";

const FIRST_PORT = 4318;
const publicFolder = join(import.meta.dirname, "public");
const notebookAssets = resolve(import.meta.dirname, "..", "skills", "notebook", "assets");
const files = {
  "/": [join(publicFolder, "index.html"), "text/html; charset=utf-8"],
  "/app.css": [join(publicFolder, "app.css"), "text/css"],
  "/app.js": [join(publicFolder, "app.js"), "text/javascript"],
  "/flight.js": [join(publicFolder, "flight.js"), "text/javascript"],
  "/three.js": [join(publicFolder, "three.js"), "text/javascript"],
  "/paper.css": [join(notebookAssets, "paper.css"), "text/css"],
  "/fonts/ui.woff2": [join(notebookAssets, "fonts", "instrument_sans-400_700-latin.woff2"), "font/woff2"],
  "/fonts/code.woff2": [join(notebookAssets, "fonts", "jetbrains_mono-400_600-latin.woff2"), "font/woff2"],
};
const appPolicy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; frame-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const pagePolicy = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; frame-ancestors 'self'";

function savedKey(file) {
  try {
    const { key } = JSON.parse(readFileSync(file, "utf8"));
    if (/^[a-f0-9]{48}$/.test(key)) return key;
  } catch {}
  const key = randomBytes(24).toString("hex");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ key }), { mode: 0o600 });
  return key;
}
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createWorkspace(keyFile) {
  const key = savedKey(keyFile);
  const listeners = new Set();
  const state = { messages: [], busy: false, status: "", draft: null, page: null, name: "", waiting: false };
  let session;
  let server;
  let port;
  let view = null;

  const origin = () => `http://127.0.0.1:${port}`;
  const send = (type, data) => {
    const line = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const listener of listeners) listener.write(line);
  };
  const snapshot = () => ({ ...state, pages: listPages(), live: Boolean(session) });
  const allowed = (request) => {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!hosts.includes(request.headers.host)) return false;
    const cookie = request.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(`bob${port}=`));
    return Boolean(cookie) && same(cookie.slice(`bob${port}=`.length), key);
  };
  const reply = (response, status, type, body, headers = {}) => {
    response.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...headers });
    response.end(body);
  };
  const readBody = (request) => new Promise((done, fail) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 40000) { fail(new Error("Too long")); request.destroy(); }
    });
    request.on("end", () => { try { done(JSON.parse(body)); } catch (error) { fail(error); } });
    request.on("error", fail);
  });

  async function handle(request, response) {
    const url = new URL(request.url, origin());
    const path = url.pathname;
    const given = url.searchParams.get("key");
    if (request.method === "GET" && path === "/" && given !== null) {
      if (!same(given, key)) return reply(response, 403, "text/plain", "This link is not valid. Type /study in Bob to open a new one.");
      const page = url.searchParams.get("page");
      return reply(response, 303, "text/plain", "", {
        location: page && isSlug(page) ? `/?page=${page}` : "/",
        "set-cookie": `bob${port}=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`,
      });
    }
    if (!allowed(request)) return reply(response, 403, "text/plain; charset=utf-8", "Type /study in Bob to open your lessons.");
    if (request.method === "GET" && files[path]) {
      const [file, type] = files[path];
      return reply(response, 200, type, readFileSync(file), path === "/" ? { "content-security-policy": appPolicy } : {});
    }
    if (request.method === "GET" && path.startsWith("/pages/")) {
      const slug = path.match(/^\/pages\/([^/]+)\.html$/)?.[1] ?? "";
      const file = join(pagesFolder(), `${slug}.html`);
      if (!isSlug(slug) || !existsSync(file)) return reply(response, 404, "text/plain", "That page is not in your lessons.");
      return reply(response, 200, "text/html; charset=utf-8", readFileSync(file), { "content-security-policy": pagePolicy });
    }
    if (request.method === "GET" && path === "/events") {
      response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      response.write(`retry: 1500\nevent: hello\ndata: ${JSON.stringify(snapshot())}\n\n`);
      listeners.add(response);
      const beat = setInterval(() => response.write(": beat\n\n"), 20000);
      response.on("close", () => { clearInterval(beat); listeners.delete(response); });
      return undefined;
    }
    if (request.method === "POST" && [origin(), `http://localhost:${port}`].includes(request.headers.origin) && request.headers["content-type"] === "application/json") {
      const body = await readBody(request);
      if (!session) return reply(response, 503, "application/json", '{"error":"Bob is closed"}');
      if (path === "/send" && typeof body.text === "string" && body.text.trim()) {
        view = body.view && isSlug(String(body.view.page ?? "")) ? { page: body.view.page, step: Number(body.view.step) || 1, title: String(body.view.title ?? "").slice(0, 120) } : null;
        session.send(body.text.trim());
        return reply(response, 200, "application/json", "{}");
      }
      if (path === "/stop") {
        session.stop();
        return reply(response, 200, "application/json", "{}");
      }
    }
    return reply(response, 404, "text/plain", "Nothing here.");
  }

  const listen = (candidate) => new Promise((done, fail) => {
    const attempt = createServer((request, response) => {
      handle(request, response).catch(() => {
        if (response.headersSent) response.end();
        else reply(response, 400, "text/plain", "That request did not work.");
      });
    });
    attempt.once("error", fail);
    attempt.listen(candidate, "127.0.0.1", () => { server = attempt; port = attempt.address().port; attempt.unref(); done(); });
  });

  let starting;
  return {
    state,
    get watching() { return listeners.size > 0; },
    start() {
      starting ??= (async () => {
        for (let offset = 0; offset < 10; offset++) {
          try { return await listen(FIRST_PORT + offset); } catch (error) { if (error.code !== "EADDRINUSE") throw error; }
        }
        return listen(0);
      })().catch((error) => { starting = undefined; throw error; });
      return starting;
    },
    address: (page) => `${origin()}/?page=${page}`,
    link: (page) => `${origin()}/?key=${key}${page ? `&page=${page}` : ""}`,
    attach(next, messages, name) {
      session = next;
      Object.assign(state, { messages, name, busy: false, status: "", draft: null, waiting: false });
      send("hello", snapshot());
    },
    detach() {
      session = undefined;
      Object.assign(state, { busy: false, status: "", draft: null });
      send("closed", {});
    },
    message(entry) {
      const index = state.messages.findIndex(({ id }) => id === entry.id);
      if (index < 0) state.messages.push(entry);
      else state.messages[index] = entry;
      send("message", entry);
    },
    drop(id) {
      state.messages = state.messages.filter((entry) => entry.id !== id);
      send("drop", { id });
    },
    status(busy, status = "", waiting = false) {
      Object.assign(state, { busy, status, waiting });
      send("status", { busy, status, waiting });
    },
    draft(draft) {
      state.draft = draft;
      send("draft", draft);
    },
    page(slug) {
      state.draft = null;
      state.page = slug;
      send("page", { slug, pages: listPages() });
    },
    takeView() {
      const last = view;
      view = null;
      return last;
    },
    close() {
      session = undefined;
      send("closed", {});
      for (const listener of listeners) listener.end();
      listeners.clear();
      server?.close();
      server = undefined;
      starting = undefined;
    },
  };
}
