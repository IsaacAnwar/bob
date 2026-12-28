import type { Theme } from "@earendil-works/pi-coding-agent";

const B = [
  "##.....",
  "##.....",
  "##.....",
  "######.",
  "#######",
  "##...##",
  "##...##",
  "##...##",
  "#######",
  "######.",
];
const O = [
  ".#####.",
  "#######",
  "##...##",
  "##...##",
  "##...##",
  "#######",
  ".#####.",
];
const GAP = "  ";
const HEADROOM = B.length - O.length;
const BLOCKS = [" ", "▀", "▄", "█"];

export const WORDMARK_WIDTH = B[0].length * 3 + GAP.length * 2;
export const BOB_LIFTS = [3, 3, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 1, 0];

function toRows(pixels: string[]) {
  const rows: string[] = [];
  for (let y = 0; y < pixels.length; y += 2) {
    rows.push(
      [...pixels[y]]
        .map((top, x) => BLOCKS[(top === "#" ? 1 : 0) + (pixels[y + 1]?.[x] === "#" ? 2 : 0)])
        .join(""),
    );
  }
  return rows;
}

function liftedO(lift: number) {
  const blank = ".".repeat(O[0].length);
  const above = Math.max(0, HEADROOM - lift);
  return [...Array(above).fill(blank), ...O, ...Array(HEADROOM - above).fill(blank)];
}

export function wordmark(theme: Theme, lift = 0) {
  const b = toRows(B);
  const o = toRows(liftedO(lift));
  return b.map((row, index) =>
    theme.fg("accent", row) + GAP + theme.fg("borderAccent", o[index]) + GAP + theme.fg("accent", row));
}

export function smallWordmark(theme: Theme) {
  const b = theme.bold(theme.fg("accent", "b"));
  return b + theme.bold(theme.fg("borderAccent", "o")) + b;
}
