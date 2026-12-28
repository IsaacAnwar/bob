import { homedir } from "node:os";
import { basename } from "node:path";
import type { ExtensionAPI, ExtensionContext, ReadonlyFooterDataProvider, Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

const MARGIN = 2;
const METER_WIDTH = 8;
const MAX_FOLDER_WIDTH = 24;
const THINKING_BARS: Record<string, number> = { minimal: 1, low: 1, medium: 2, high: 3, xhigh: 3, max: 3 };

function spread(left: string, right: string, width: number) {
  const inner = Math.max(0, width - MARGIN * 2);
  const end = truncateToWidth(right, inner, "…");
  const room = inner - visibleWidth(end) - 2;
  const start = room > 3 ? truncateToWidth(left, room, "…") : "";
  const gap = " ".repeat(Math.max(0, inner - visibleWidth(start) - visibleWidth(end)));
  return truncateToWidth(" ".repeat(MARGIN) + start + gap + end, width, "");
}

function sessionCost(ctx: ExtensionContext) {
  let cost = 0;
  for (const entry of ctx.sessionManager.getEntries()) {
    if (entry.type === "message" && entry.message.role === "assistant") cost += entry.message.usage.cost.total;
  }
  return cost;
}

export function connectedModel(ctx: ExtensionContext) {
  return ctx.model && ctx.model.provider !== "unknown" ? ctx.model : undefined;
}

function thinkingMeter(level: string, theme: Theme) {
  const lit = THINKING_BARS[level] ?? 0;
  return [..."▂▄▆"].map((bar, index) => theme.fg(index < lit ? "warning" : "borderMuted", bar)).join("");
}

function contextMeter(percent: number, color: ThemeColor, theme: Theme) {
  const filled = percent > 0 ? Math.min(METER_WIDTH, Math.max(1, Math.round(percent / 100 * METER_WIDTH))) : 0;
  return theme.fg(color, "━".repeat(filled)) + theme.fg("borderMuted", "━".repeat(METER_WIDTH - filled));
}

function modelStatus(pi: ExtensionAPI, ctx: ExtensionContext, theme: Theme, room: number) {
  const model = connectedModel(ctx);
  if (!model) return theme.fg("warning", "/claude or /login to connect a model");

  const level = pi.getThinkingLevel();
  const percent = Math.min(100, Math.round(ctx.getContextUsage()?.percent ?? 0));
  const color = percent >= 80 ? "error" : percent >= 50 ? "warning" : "success";
  const name = theme.fg("borderAccent", model.name || model.id);
  const bars = model.reasoning && level !== "off" ? thinkingMeter(level, theme) : "";
  const thinking = bars && `${bars} ${theme.fg("warning", level)}`;
  const amount = theme.fg(color, `${percent}%`);
  const context = `${contextMeter(percent, color, theme)} ${amount}`;
  const layouts = [[name, thinking, context], [name, bars, context], [name, bars, amount], [name, amount]]
    .map((parts) => parts.filter(Boolean).join("   "));
  return layouts.find((layout) => visibleWidth(layout) <= room) ?? name;
}

export function createFooter(pi: ExtensionAPI, ctx: ExtensionContext, theme: Theme, data: ReadonlyFooterDataProvider, isLive: () => boolean) {
  let lines: string[] = [];
  return {
    invalidate() {},
    render(width: number) {
      if (!isLive()) return lines.map((line) => truncateToWidth(line, width, ""));
      const folder = ctx.cwd === homedir() ? "~" : basename(ctx.cwd) || ctx.cwd;
      const place = theme.fg("accent", `▪ ${folder}`);
      const room = width - MARGIN * 2 - Math.min(visibleWidth(place), MAX_FOLDER_WIDTH) - 2;
      lines = [spread(place, modelStatus(pi, ctx, theme, room), width)];
      if (ctx.ui.getToolsExpanded()) {
        const branch = data.getGitBranch();
        const extras = [...data.getExtensionStatuses().values()].map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean).map((text) => theme.fg("muted", text));
        const cost = sessionCost(ctx);
        if (cost > 0) extras.push(theme.fg("success", `$${cost.toFixed(2)}`));
        if (branch || extras.length) {
          lines.push(spread(branch ? theme.fg("success", `▪ ${branch}`) : "", extras.join("   "), width));
        }
      }
      return lines;
    },
  };
}
