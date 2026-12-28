import { spawn } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { buildPage, isSlug, readSource, titleOf } from "../skills/notebook/scripts/build.mjs";
import { renderMarkdown, renderPlain } from "./render.mjs";
import { createWorkspace } from "./server.mjs";

type Workspace = ReturnType<typeof createWorkspace>;
type Block = { type: string; text?: string; name?: string; arguments?: Record<string, unknown> };
type Message = { role: string; content?: string | Block[]; display?: boolean };

const SHARED = Symbol.for("bob.workspace");
const shared = globalThis as unknown as Record<symbol, Workspace | undefined>;
const workspace = () => (shared[SHARED] ??= createWorkspace(join(getAgentDir(), "bob-workspace.json")));

const JOBS: Record<string, string> = {
  make_page: "Writing your lesson",
  read: "Reading",
  bash: "Working on it",
  web_search: "Searching the web",
};

function wordsOf(message: Message) {
  if (typeof message.content === "string") return message.content;
  return (message.content ?? []).filter((block) => block.type === "text").map((block) => block.text ?? "").join("\n\n");
}

function shown(message: Message) {
  if (message.role !== "user" && message.role !== "assistant") return undefined;
  const text = wordsOf(message).replace(/<skill name="([^"]+)"[\s\S]*?<\/skill>\s*/g, "/$1 ").trim();
  if (!text) return undefined;
  return message.role === "user" ? { role: "you", html: renderPlain(text) } : { role: "bob", html: renderMarkdown(text) };
}

function history(ctx: ExtensionContext) {
  return ctx.sessionManager.getBranch().flatMap((entry) => {
    const message = entry.type === "message" ? shown(entry.message as Message) : undefined;
    return message ? [{ id: entry.id, ...message }] : [];
  });
}

function draftOf(message: Message) {
  if (typeof message.content === "string") return undefined;
  const call = message.content?.find((block) => block.type === "toolCall" && block.name === "make_page");
  if (!call) return undefined;
  const html = typeof call.arguments?.html === "string" ? call.arguments.html : "";
  const steps = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map((match) => match[1].replace(/<[^>]+>|\\[()]/g, "").trim());
  if (/<section class="test">/.test(html)) steps.push("Test yourself");
  return { title: titleOf(html), steps };
}

function openInBrowser(target: string) {
  if (process.env.BOB_NO_BROWSER) return;
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
  spawn(command, [target], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

export default function (pi: ExtensionAPI) {
  let current: ExtensionContext | undefined;
  let live = false;
  let running = false;
  let liveId: string | undefined;
  let counter = 0;
  let lastPush = 0;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let lastDraft = "";

  async function open(ctx: ExtensionContext, page?: string) {
    const place = workspace();
    await place.start();
    if (!live) {
      live = true;
      place.attach({
        send: (text: string) => pi.sendUserMessage(text, running ? { deliverAs: "steer" } : undefined),
        stop: () => current?.abort(),
      }, history(ctx), pi.getSessionName() ?? "");
      if (running) place.status(true, "Thinking");
    }
    if (!place.watching) openInBrowser(place.link(page));
    return place;
  }

  pi.on("session_start", async (_event, ctx) => {
    current = ctx;
    if (ctx.mode === "tui" && shared[SHARED]?.watching) await open(ctx);
  });

  pi.on("session_shutdown", (event) => {
    clearTimeout(pending);
    if (!live) return;
    live = false;
    if (event.reason === "quit") shared[SHARED]?.close();
    else shared[SHARED]?.detach();
  });

  pi.on("before_agent_start", (event) => {
    if (event.messageType !== "user") return undefined;
    const view = live ? workspace().takeView() : null;
    if (!view) return undefined;
    return {
      message: {
        customType: "bob-view",
        display: false,
        content: `The learner sent this from the lesson website. They have the page "${view.page}" open at step ${view.step}${view.title ? `, "${view.title}"` : ""}. Answer about that step unless they ask about something else. Chat is a narrow column, so keep the answer short.`,
      },
    };
  });

  pi.on("agent_start", (_event, ctx) => {
    current = ctx;
    running = true;
    if (live) workspace().status(true, "Thinking");
  });
  pi.on("agent_settled", () => {
    running = false;
    if (!live) return;
    workspace().draft(null);
    workspace().status(false);
  });
  pi.on("ui_prompt_start", () => { if (live) workspace().status(true, "Bob has a question for you in the terminal", true); });
  pi.on("ui_prompt_end", () => { if (live) workspace().status(running, running ? "Thinking" : ""); });
  pi.on("tool_execution_start", (event) => { if (live) workspace().status(true, JOBS[event.toolName] ?? "Working on it"); });
  pi.on("tool_execution_end", () => { if (live) workspace().status(true, "Thinking"); });

  pi.on("message_start", (event) => {
    if (!live) return;
    liveId = `live-${++counter}-${Date.now()}`;
    lastDraft = "";
    const message = shown(event.message as Message);
    if (message) workspace().message({ id: liveId, ...message });
  });

  pi.on("message_update", async (event, ctx) => {
    const draft = draftOf(event.message as Message);
    if (draft && ctx.mode === "tui") {
      const key = JSON.stringify(draft);
      if (key !== lastDraft) {
        lastDraft = key;
        const place = await open(ctx);
        place.status(true, JOBS.make_page);
        place.draft(draft);
      }
    }
    if (!live || !liveId) return;
    const id = liveId;
    const push = () => {
      lastPush = Date.now();
      const message = shown(event.message as Message);
      if (message && live) workspace().message({ id, ...message });
    };
    clearTimeout(pending);
    if (Date.now() - lastPush > 90) push();
    else pending = setTimeout(push, 90);
  });

  pi.on("message_end", (event) => {
    clearTimeout(pending);
    if (!live || !liveId) return;
    const message = shown(event.message as Message);
    if (message) workspace().message({ id: liveId, ...message });
    liveId = undefined;
  });

  pi.registerCommand("study", {
    description: "Open your lessons in the browser with this chat beside them",
    handler: async (_args, ctx) => {
      const place = await open(ctx);
      ctx.ui.notify(`Your lessons are open at ${place.link().split("?")[0]}`, "info");
    },
  });

  pi.registerTool({
    name: "make_page",
    label: "Notebook page",
    description: "Build a teaching page in the learner's notebook, test it, and show it beside the chat. Send the full content in html for a new page. To fix or change a page, send only edits. Read the notebook skill before the first use, and the lesson skill for a lesson.",
    promptSnippet: "Build or change a teaching page in the learner's notebook",
    promptGuidelines: [
      "Use make_page for every lesson, study page, cheat sheet, or diagram page. Never write those files yourself.",
      "When make_page reports problems, fix them with make_page edits instead of sending the whole page again.",
    ],
    parameters: Type.Object({
      slug: Type.String({ description: "Short name in lowercase with hyphens, such as overfitting" }),
      kind: Type.Union([Type.Literal("lesson"), Type.Literal("sheet")], { description: "lesson teaches in steps and ends with a test. sheet is a cheat sheet or a reference." }),
      html: Type.Optional(Type.String({ description: "The whole page content" })),
      edits: Type.Optional(Type.Array(Type.Object({
        find: Type.String({ description: "Exact text that appears once in the page content" }),
        replace: Type.String(),
      }), { description: "Changes to a page that already exists" })),
    }),
    renderCall(args, theme) {
      const title = titleOf(typeof args.html === "string" ? args.html : "") || args.slug || "";
      return new Text(`${theme.fg("accent", args.edits ? "Fixing" : "Writing")} ${theme.fg("text", title)}`, 0, 0);
    },
    renderResult(result, { isPartial }, theme) {
      const first = result.content[0];
      const text = first?.type === "text" ? first.text : "";
      return new Text(theme.fg("muted", isPartial ? "Testing the page" : text.split("\n\n")[0]), 0, 0);
    },
    async execute(_id, params, _signal, onUpdate, ctx) {
      if (!isSlug(params.slug)) throw new Error("Use lowercase letters, numbers, and hyphens in the slug.");
      let html = params.html ?? readSource(params.slug);
      if (html === undefined) throw new Error(`There is no page called ${params.slug}. Send the whole content in html.`);
      for (const { find, replace } of params.edits ?? []) {
        const count = html.split(find).length - 1;
        if (count !== 1) throw new Error(`This text appears ${count} times in the page, so it cannot be replaced. Nothing was changed. Text: ${find.slice(0, 200)}`);
        html = html.replace(find, () => replace);
      }
      onUpdate?.({ content: [{ type: "text", text: "Testing the page" }], details: undefined });
      if (live) workspace().status(true, "Checking the page");
      const result = await buildPage({ slug: params.slug, html, kind: params.kind });
      if (result.problems.length) {
        throw new Error(`The page is not ready. The learner cannot see it yet. Fix these with edits:\n${result.problems.map((problem: string) => `- ${problem}`).join("\n")}`);
      }
      let link = pathToFileURL(result.output!).href;
      if (ctx.mode === "tui") {
        const place = await open(ctx, params.slug);
        place.page(params.slug);
        link = place.address(params.slug);
      } else if (ctx.mode === "print") {
        openInBrowser(result.output!);
      }
      return {
        content: [{ type: "text", text: `"${result.title}" is ready at ${link}\n\nThe learner can see it now. Reply with one or two sentences that say where to start, then end with the link on its own line, written out in full: ${link}\nDo not repeat the lesson in chat.` }],
        details: undefined,
      };
    },
  });
}
