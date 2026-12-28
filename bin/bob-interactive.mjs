import { join } from "node:path";
import { pathToFileURL } from "node:url";

const bundle = join(import.meta.dirname, "..", "runtime", "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle");
const load = (file) => import(pathToFileURL(join(bundle, file)).href);
const { DefaultPackageManager, SettingsManager } = await load("index.js");

const otherInterfaces = /(?:^|[:/\\])(?:pi-open-tui|pi-powerline-footer|neon-header)(?:@[^/\\]*)?[/\\]?$/;
const settings = SettingsManager.prototype;
const getGlobalSettings = settings.getGlobalSettings;

settings.getGlobalSettings = function () {
  const current = getGlobalSettings.call(this);
  if (!current.packages) return current;
  const packages = current.packages.filter((entry) => !otherInterfaces.test(typeof entry === "string" ? entry : entry.source));
  return { ...current, packages };
};
settings.getQuietStartup = () => true;
settings.getHideThinkingBlock = () => true;
settings.getCollapseChangelog = () => true;
DefaultPackageManager.prototype.checkForAvailableUpdates = async () => [];
process.env.PI_SKIP_VERSION_CHECK ??= "1";

await load("cli.js");
