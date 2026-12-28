import { homedir } from "node:os";
import { basename } from "node:path";
import type { ExtensionAPI, ExtensionContext, ReadonlyFooterDataProvider, Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

const MARGIN = 2;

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

export function createFooter(pi: ExtensionAPI, ctx: ExtensionContext, theme: Theme, data: ReadonlyFooterDataProvider) {
  return {
    invalidate() {},
    render(width: number) {
      const dot = theme.fg("dim", " · ");
      const folder = ctx.cwd === homedir() ? "~" : basename(ctx.cwd) || ctx.cwd;
      const thinking = pi.getThinkingLevel();
      const percent = Math.round(ctx.getContextUsage()?.percent ?? 0);
      const model = connectedModel(ctx);
      const status = model
        ? [theme.fg("muted", model.name || model.id)]
        : [theme.fg("warning", "/login to connect a model")];
      if (model?.reasoning && thinking !== "off") status.push(theme.fg("muted", thinking));
      if (percent > 0) status.push(theme.fg(percent >= 80 ? "warning" : "muted", `${percent}% full`));

      const lines = [spread(theme.fg("muted", folder), status.join(dot), width)];
      if (ctx.ui.getToolsExpanded()) {
        const branch = data.getGitBranch();
        const extras = [...data.getExtensionStatuses().values()].map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
        const cost = sessionCost(ctx);
        if (cost > 0) extras.push(theme.fg("muted", `$${cost.toFixed(2)}`));
        if (branch || extras.length) lines.push(spread(theme.fg("muted", branch ?? ""), extras.join(dot), width));
      }
      return lines;
    },
  };
}
