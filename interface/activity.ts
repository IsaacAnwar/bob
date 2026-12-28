import { basename, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { AssistantMessageComponent, ToolExecutionComponent, UserMessageComponent, type Theme } from "@earendil-works/pi-coding-agent";
import { Container, truncateToWidth, type Component } from "@earendil-works/pi-tui";

const INDENT = "  ";
const BAR_WIDTH = 12;
const BAR_LIT = 4;
const BAR_STEP_MS = 90;
const OWN_GUIDES = fileURLToPath(new URL("../skills", import.meta.url)) + sep;
const ORIGINAL = Symbol.for("bob.activity.original");

type Args = Record<string, unknown>;
type Step = { doing: string; done: string; failed?: string; detail?: string; silent?: boolean; retried?: boolean };
type ToolRow = Component & {
  toolName: string;
  args: Args | undefined;
  expanded: boolean;
  isPartial: boolean;
  imageComponents: unknown[];
  result?: { isError?: boolean; content?: { type: string; text?: string }[]; details?: { curatorUrl?: string } };
  setExpanded(expanded: boolean): void;
};
type Originals = {
  render: ToolRow["render"];
  handleMouse: NonNullable<Component["handleMouse"]>;
  addChild: Container["addChild"];
};

const places = new WeakMap<object, { parent: Container; index: number }>();

function words(value: unknown): string {
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === "string" ? text.replace(/[\p{Cc}$\\]+/gu, " ").replace(/\s+/g, " ").trim() : "";
}

function site(value: unknown) {
  const address = words(value);
  return URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, "") : address;
}

function describe(tool: string, args: Args): Step {
  const path = words(args.path);
  const file = basename(path);
  switch (tool) {
    case "web_search":
      return { doing: "Searching the web", done: "Searched the web", detail: words(args.query ?? args.queries) };
    case "fetch_content":
      return { doing: "Opening a web page", done: "Opened a web page", detail: site(args.url ?? args.urls) };
    case "get_search_content":
      return { doing: "Reading the results", done: "Read the results" };
    case "source_check":
      return { doing: "Checking sources", done: "Checked sources" };
    case "web_enable":
      return { doing: "Getting ready to search", done: "Got ready to search", silent: true };
    case "read":
      return { doing: "Reading", done: "Read", detail: file, silent: file === "SKILL.md" || path.startsWith(OWN_GUIDES) };
    case "write":
      return { doing: "Writing", done: "Wrote", detail: file };
    case "edit":
      return { doing: "Editing", done: "Edited", detail: file };
    case "grep":
    case "find":
    case "ls":
      return { doing: "Looking through files", done: "Looked through files", detail: words(args.pattern) || file };
    case "bash":
    case "powershell":
      return words(args.command).includes("scripts/build.mjs")
        ? { doing: "Building your page", done: "Built your page" }
        : { doing: "Running a command", done: "Ran a command" };
    case "make_page":
      return { doing: "Making your page", done: "Made your page", failed: "Your page isn't ready yet", retried: true };
    case "memory_read":
    case "memory_search":
      return { doing: "Checking my notes", done: "Checked my notes" };
    case "memory_write":
      return { doing: "Saving a note", done: "Saved a note" };
    case "subagent":
      return { doing: "Asking a helper", done: "Asked a helper" };
    default: {
      const name = tool.replace(/^mcp__/, "").replace(/_+/g, " ");
      return { doing: `Using ${name}`, done: `Used ${name}` };
    }
  }
}

function isRow(component: unknown): component is ToolRow {
  return component instanceof ToolExecutionComponent;
}

function isCompact(row: ToolRow) {
  return !row.expanded && row.imageComponents.length === 0 && !(row.isPartial && row.result?.details?.curatorUrl);
}

function isFinished(row: ToolRow) {
  return !row.isPartial && !row.result?.isError;
}

function wasRetried(row: ToolRow) {
  const place = places.get(row);
  const later = place ? place.parent.children.slice(place.parent.children.indexOf(row) + 1) : [];
  for (const sibling of later) {
    if (sibling instanceof UserMessageComponent) return false;
    if (isRow(sibling) && sibling.toolName === row.toolName) return true;
  }
  return false;
}

function isHidden(row: ToolRow) {
  if (!isCompact(row)) return false;
  const step = describe(row.toolName, row.args ?? {});
  return row.result?.isError ? step.retried === true && wasRetried(row) : step.silent === true;
}

function isEmptyMessage(component: unknown) {
  return component instanceof AssistantMessageComponent &&
    (component as unknown as { contentContainer: Container }).contentContainer.children.length === 0;
}

function neighbor(row: ToolRow, direction: -1 | 1): Component | undefined {
  const place = places.get(row);
  if (!place) return undefined;
  const siblings = place.parent.children;
  if (siblings[place.index] !== row) place.index = siblings.indexOf(row);
  if (place.index < 0) return undefined;
  for (let index = place.index + direction; index >= 0 && index < siblings.length; index += direction) {
    const sibling = siblings[index];
    if (!isEmptyMessage(sibling) && !(isRow(sibling) && isHidden(sibling))) return sibling;
  }
  return undefined;
}

function repeats(row: ToolRow, other: Component | undefined): other is ToolRow {
  return isRow(other) && isCompact(other) && isFinished(row) && isFinished(other) &&
    describe(row.toolName, row.args ?? {}).done === describe(other.toolName, other.args ?? {}).done;
}

function loadingBar(theme: Theme) {
  const position = Math.floor(Date.now() / BAR_STEP_MS) % (BAR_WIDTH + BAR_LIT) - BAR_LIT;
  return Array.from({ length: BAR_WIDTH }, (_, index) =>
    theme.fg(index > position && index <= position + BAR_LIT ? "borderAccent" : "borderMuted", "━")).join("");
}

function problem(row: ToolRow) {
  const lines = row.result?.content?.find((part) => part.type === "text")?.text?.split("\n").filter((line) => line.trim()) ?? [];
  return words(lines.find((line) => line.startsWith("- "))?.slice(2) ?? lines[0]);
}

function renderCompact(row: ToolRow, theme: Theme, width: number) {
  if (isHidden(row) || repeats(row, neighbor(row, 1))) return [];

  let count = 1;
  let previous = neighbor(row, -1);
  while (repeats(row, previous)) {
    count++;
    previous = neighbor(previous, -1);
  }

  const { doing, done, failed = `${doing} didn't work`, detail = "" } = describe(row.toolName, row.args ?? {});
  const parts = row.isPartial
    ? [theme.fg("accent", "›"), theme.fg("text", doing), loadingBar(theme), theme.fg("dim", detail)]
    : row.result?.isError
      ? [theme.fg("warning", "!"), theme.fg("muted", failed), theme.fg("dim", problem(row))]
      : [theme.fg("success", "✓"), theme.fg("muted", count > 1 ? `${done} ×${count}` : done), theme.fg("dim", count > 1 ? "" : detail)];
  const [mark, ...rest] = parts;
  const line = truncateToWidth(`${INDENT}${mark} ${rest.join("  ")}`.trimEnd(), Math.max(1, width - INDENT.length), "…");
  return isRow(previous) && isCompact(previous) ? [line] : ["", line];
}

export function installActivity(theme: Theme) {
  const rowPrototype = ToolExecutionComponent.prototype as unknown as ToolRow & Record<symbol, Originals | undefined>;
  const containerPrototype = Container.prototype;
  const originals = rowPrototype[ORIGINAL] ?? {
    render: rowPrototype.render,
    handleMouse: rowPrototype.handleMouse!,
    addChild: containerPrototype.addChild,
  };
  rowPrototype[ORIGINAL] = originals;

  containerPrototype.addChild = function (component) {
    if (isRow(component)) places.set(component, { parent: this, index: this.children.length });
    return originals.addChild.call(this, component);
  };
  rowPrototype.render = function (this: ToolRow, width) {
    return isCompact(this) ? renderCompact(this, theme, width) : originals.render.call(this, width);
  };
  rowPrototype.handleMouse = function (this: ToolRow, event) {
    if (!isCompact(this)) return originals.handleMouse.call(this, event);
    if (event.type !== "click" || event.button !== "left") return undefined;
    this.setExpanded(true);
    return { handled: true };
  };
}
