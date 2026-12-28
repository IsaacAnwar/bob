import { join } from "node:path";
import { pathToFileURL } from "node:url";

const bundle = join(import.meta.dirname, "..", "runtime", "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle");
const load = (file) => import(pathToFileURL(join(bundle, file)).href);
const { DefaultPackageManager, InteractiveMode, SettingsManager } = await load("index.js");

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

const CLAUDE = "claude-code";
const interactive = InteractiveMode.prototype;
const { getLoginProviderOptions, startProviderLogin } = interactive;

interactive.getLoginProviderOptions = function (authType) {
  const others = getLoginProviderOptions.call(this, authType).filter(({ id }) => id !== CLAUDE);
  if (authType === "api_key" || !this.session.modelRuntime.getProvider(CLAUDE)) return others;
  const installed = this.session.modelRuntime.getProviderAuthStatus(CLAUDE).configured;
  return [{
    id: CLAUDE,
    name: "Claude",
    authType: "oauth",
    method: { name: "Claude plan through Claude Code by Anthropic" },
    status: installed ? { type: "oauth", source: "through your Claude Code" } : undefined,
    subscription: true,
  }, ...others];
};
interactive.startProviderLogin = async function (option, onBack) {
  if (option.id !== CLAUDE) return startProviderLogin.call(this, option, onBack);
  try {
    await globalThis[Symbol.for("bob.claude.login")]();
  } catch (error) {
    this.showError(error instanceof Error ? error.message : String(error));
  }
};

await load("cli.js");
