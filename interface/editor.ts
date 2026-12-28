import { CustomEditor, type Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, type EditorTheme, type KeybindingsManager, type TUI } from "@earendil-works/pi-tui";
import { edge, pad } from "./frame.ts";

const LEFT = 4;
const RIGHT = 2;
const MIN_FRAME_WIDTH = 24;
const PLACEHOLDER = "Ask Bob anything";

export class BobEditor extends CustomEditor {
  private readonly palette: () => Theme;
  private hiddenAbove = 0;
  private hiddenBelow = 0;

  constructor(tui: TUI, editorTheme: EditorTheme, keybindings: KeybindingsManager, palette: () => Theme) {
    super(tui, editorTheme, keybindings);
    this.palette = palette;
  }

  renderTopBorder(width: number, hiddenLineCount: number) {
    this.hiddenAbove = hiddenLineCount;
    return super.renderTopBorder(width, hiddenLineCount);
  }

  renderBottomBorder(width: number, hiddenLineCount: number) {
    this.hiddenBelow = hiddenLineCount;
    return super.renderBottomBorder(width, hiddenLineCount);
  }

  render(width: number) {
    if (width < MIN_FRAME_WIDTH) return super.render(width);

    const theme = this.palette();
    const border = (text: string) => this.borderColor(text);
    const inner = width - LEFT - RIGHT;
    const lines = super.render(inner);
    const rows = (this as unknown as { renderedVisibleLineCount: number }).renderedVisibleLineCount;
    const more = (arrow: string, count: number) => count > 0 ? theme.fg("muted", `${arrow} ${count} more`) : "";
    const empty = this.getText().length === 0;

    const content = lines.slice(1, rows + 1).map((line, index) => {
      const prompt = index === 0 && this.hiddenAbove === 0 ? theme.fg("accent", "›") : " ";
      const text = empty ? `${truncateToWidth(line, 1, "")} ${theme.fg("dim", PLACEHOLDER)}` : line;
      return `${border("│")} ${prompt} ${pad(text, inner)} ${border("│")}`;
    });

    return [
      edge("╭╮", width, border, more("↑", this.hiddenAbove), "right"),
      ...content,
      edge("╰╯", width, border, more("↓", this.hiddenBelow), "right"),
      ...lines.slice(rows + 2).map((line) => pad(" ".repeat(LEFT) + line, width)),
    ];
  }

  handleMouse(event: Parameters<CustomEditor["handleMouse"]>[0]) {
    if (event.width < MIN_FRAME_WIDTH) return super.handleMouse(event);
    return super.handleMouse({ ...event, x: Math.max(0, event.x - LEFT), width: event.width - LEFT - RIGHT });
  }
}
