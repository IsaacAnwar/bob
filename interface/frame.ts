import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

type Paint = (text: string) => string;

export function pad(text: string, width: number) {
  const fitted = truncateToWidth(text, Math.max(0, width), "…");
  return fitted + " ".repeat(Math.max(0, width - visibleWidth(fitted)));
}

export function center(text: string, width: number) {
  const left = Math.max(0, Math.floor((width - visibleWidth(text)) / 2));
  return pad(" ".repeat(left) + text, width);
}

export function edge(corners: "╭╮" | "╰╯", width: number, paint: Paint, label = "", align: "center" | "right" = "center") {
  const inner = Math.max(0, width - 2);
  const text = label && visibleWidth(label) + 4 <= inner ? ` ${label} ` : "";
  const spare = inner - visibleWidth(text);
  const left = align === "right" ? Math.max(0, spare - 1) : Math.floor(spare / 2);
  return paint(corners[0] + "─".repeat(left)) + text + paint("─".repeat(spare - left) + corners[1]);
}
