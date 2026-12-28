import type { Theme } from "@earendil-works/pi-coding-agent";
import { isKeyRelease, type OverlayHandle, type TUI } from "@earendil-works/pi-tui";
import { center, edge } from "./frame.ts";
import { BOB_LIFTS, wordmark } from "./wordmark.ts";

const WIDTH = 46;
const HEIGHT = 13;
const INPUT_BOTTOM = 8;
const INPUT_HEIGHT = 5;
const FRAME_MS = 70;
const TERMINAL_REPORT = /^\x1b(?:[\]P_]|\[[?>IO]|\[\d+(?:;\d+)*[Rtnc]$)/;
const MOUSE = /^\x1b\[(?:<|M)/;

export function isKeypress(data: string) {
  return data.length > 0 && !isKeyRelease(data) && !TERMINAL_REPORT.test(data) && !MOUSE.test(data);
}

export function showWelcome(tui: TUI, theme: () => Theme, needsLogin: boolean) {
  let step = 0;
  let handle: OverlayHandle | undefined;
  const timer = setInterval(() => {
    step++;
    if (step >= BOB_LIFTS.length - 1) clearInterval(timer);
    tui.requestRender();
  }, FRAME_MS);

  const component = {
    invalidate() {},
    render(width: number) {
      const palette = theme();
      const border = (text: string) => palette.fg("borderMuted", text);
      const key = (name: string, label: string) => palette.fg("accent", name) + palette.fg("muted", ` ${label}`);
      const row = (text = "") => border("│") + center(text, width - 2) + border("│");
      const hints = needsLogin
        ? key("/login", "to connect a model")
        : [key("/", "commands"), key("esc", "stop"), key("ctrl+o", "details")].join("    ");
      return [
        edge("╭╮", width, border),
        row(),
        ...wordmark(palette, BOB_LIFTS[Math.min(step, BOB_LIFTS.length - 1)]).map(row),
        row(),
        row(palette.bold(palette.fg("text", "What are we learning today?"))),
        row(),
        row(hints),
        row(),
        edge("╰╯", width, border, palette.fg("muted", "just start typing")),
      ];
    },
  };

  const inputOnTop = tui.mode === "regular";
  const spaceNeeded = HEIGHT + (inputOnTop ? INPUT_BOTTOM : INPUT_HEIGHT * 2);
  const centered = Math.floor((tui.terminal.rows - HEIGHT) / 2);
  handle = tui.showOverlay(component, {
    width: WIDTH,
    anchor: "center",
    ...(inputOnTop ? { row: Math.max(INPUT_BOTTOM, centered) } : {}),
    nonCapturing: true,
    visible: (columns, rows) => columns >= WIDTH + 4 && rows >= spaceNeeded,
  });

  return () => {
    clearInterval(timer);
    handle?.hide();
    handle = undefined;
  };
}
