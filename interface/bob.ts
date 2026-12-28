import { basename } from "node:path";
import { VERSION, keyText, type ExtensionAPI, type ExtensionContext, type Theme } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, wrapTextWithAnsi, type TUI } from "@earendil-works/pi-tui";
import { installActivity } from "./activity.ts";
import { BobEditor } from "./editor.ts";
import { connectedModel, createFooter } from "./footer.ts";
import { isKeypress, showWelcome } from "./welcome.ts";
import { smallWordmark } from "./wordmark.ts";

const WAVE = ["⠄⠂⠁", "⠂⠁⠂", "⠁⠂⠄", "⠂⠄⡀", "⠄⡀⠄", "⡀⠄⠂"];

function firstKey(binding: Parameters<typeof keyText>[0]) {
  return keyText(binding).split("/")[0].replace(/^escape$/i, "esc");
}

function createHeader(theme: Theme, notices: string[]) {
  let expanded = false;
  return {
    setExpanded(value: boolean) {
      expanded = value;
    },
    invalidate() {},
    render(width: number) {
      const lines = ["", `  ${smallWordmark(theme)}`, ""];
      if (expanded) {
        const shortcuts = [
          ["/", "commands"],
          ["!", "run a shell command"],
          [firstKey("app.interrupt"), "stop"],
          [firstKey("app.model.select"), "choose a model"],
          [firstKey("app.thinking.cycle"), "change thinking"],
          [firstKey("app.thinking.toggle"), "show thinking"],
          ["/hotkeys", "all shortcuts"],
        ].filter(([key]) => key);
        const column = Math.max(...shortcuts.map(([key]) => key.length)) + 3;
        for (const [key, label] of shortcuts) {
          lines.push(`  ${theme.fg("accent", key.padEnd(column))}${theme.fg("muted", label)}`);
        }
        lines.push("", `  ${theme.fg("dim", `Pi ${VERSION}`)}`, "");
        for (const notice of notices) {
          for (const line of wrapTextWithAnsi(theme.fg("muted", notice), Math.max(1, width - 4))) lines.push(`  ${line}`);
          lines.push("");
        }
      }
      return lines.map((line) => truncateToWidth(line, width));
    },
  };
}

export default function (pi: ExtensionAPI) {
  let notices: string[] = [];
  let greet = false;
  let live = false;
  let releaseNotices: (() => void) | undefined;
  let dismissWelcome: (() => void) | undefined;

  function dismiss() {
    dismissWelcome?.();
    dismissWelcome = undefined;
  }

  function welcome(ctx: ExtensionContext, tui: TUI) {
    const close = showWelcome(tui, ctx.ui.theme, !connectedModel(ctx));
    const stopListening = ctx.ui.onTerminalInput((data) => {
      if (!isKeypress(data)) return undefined;
      dismiss();
      return matchesKey(data, "escape") || matchesKey(data, "enter") || matchesKey(data, "space")
        ? { consume: true }
        : undefined;
    });
    dismissWelcome = () => {
      stopListening();
      close();
    };
  }

  function setTitle(ctx: ExtensionContext) {
    ctx.ui.setTitle(["bob", pi.getSessionName(), basename(ctx.cwd)].filter(Boolean).join(" · "));
  }

  pi.on("session_start", (event, ctx) => {
    if (ctx.mode !== "tui") return;
    greet = event.reason === "startup" && !ctx.sessionManager.getEntries().some((entry) => entry.type === "message");
    const held: string[] = [];
    const notify = ctx.ui.notify;
    notices = held;
    ctx.ui.notify = (message, type) => {
      if (type === undefined || type === "info") held.push(message);
      else notify(message, type);
    };
    releaseNotices = () => {
      ctx.ui.notify = notify;
      releaseNotices = undefined;
    };
  });

  pi.on("resources_discover", (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    releaseNotices?.();
    const { theme: palette } = ctx.ui;
    live = true;
    installActivity(palette);
    let tui: TUI | undefined;
    ctx.ui.setHeader((headerTui, theme) => {
      tui = headerTui;
      return createHeader(theme, notices);
    });
    ctx.ui.setFooter((_tui, theme, data) => createFooter(pi, ctx, theme, data, () => live));
    ctx.ui.setEditorComponent((editorTui, editorTheme, keybindings) =>
      new BobEditor(editorTui, editorTheme, keybindings, palette));
    ctx.ui.setWorkingIndicator({ frames: WAVE.map((frame) => palette.fg("borderAccent", frame)), intervalMs: 110 });
    ctx.ui.setWorkingMessage(`thinking  ${firstKey("app.interrupt")} to stop`);
    ctx.ui.setHiddenThinkingLabel("");
    setTitle(ctx);
    if (greet && tui) welcome(ctx, tui);
    greet = false;
  });

  pi.on("session_info_changed", (_event, ctx) => {
    if (ctx.mode === "tui") setTitle(ctx);
  });
  pi.on("agent_start", dismiss);
  pi.on("session_shutdown", () => {
    live = false;
    releaseNotices?.();
    dismiss();
  });
}
