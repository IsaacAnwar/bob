import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Script } from "node:vm";

const args = process.argv.slice(2);
const source = args.find((arg) => !arg.startsWith("--"));
if (!source) {
  console.error("Usage: node build.mjs <fragment.html> [--lesson] [--no-open]");
  process.exit(1);
}

const lesson = args.includes("--lesson");
const assets = resolve(import.meta.dirname, "..", "assets");
const pages = resolve(process.env.PI_LEARN_LESSONS || join(homedir(), "Lessons"));
const output = join(pages, basename(source));
if (output === resolve(source)) {
  console.error(`Keep the fragment in ${join(pages, "source")} so the finished page does not replace it.`);
  process.exit(1);
}

const fragment = readFileSync(source, "utf8");
const problems = [];
const stop = () => {
  if (!problems.length) return;
  console.error(problems.map((problem) => `- ${problem}`).join("\n"));
  process.exit(1);
};

const scripts = [...fragment.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
const markup = fragment.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const words = plain(markup.replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g, " ")).split(" ").filter(Boolean).length;
const title = plain(markup.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
const predict = markup.match(/<section\b[^>]*class="predict"[^>]*>[\s\S]*?<\/section>/i)?.[0];
const choices = (predict?.match(/<button\b/gi) ?? []).length;
const answer = Number(predict?.match(/data-answer="(\d+)"/)?.[1] ?? NaN);
const limit = lesson ? 120 : 400;

if (!title) problems.push("Add an <h1> title.");
if (words > limit) problems.push(`Cut the text to ${limit} words or fewer. It has ${words}.`);
if (/<!doctype|<html\b|<head\b|<body\b/i.test(fragment)) problems.push("Write only the page content. The notebook adds the document around it.");
if (/(?:src|href)=["']?(?:https?:)?\/\/|@import|\bfetch\(|import\(|<link\b|<script\b[^>]*\bsrc=/i.test(fragment)) problems.push("Remove anything loaded from the web or another file.");
if (/<style\b|\sstyle=|\.style\b|\.cssText\b/i.test(fragment)) problems.push("Remove custom styles. Use the notebook parts.");
if (/\b(?:rgba?|hsla?|oklch)\(|(?:fill|stroke|color|background)\b[^;\n]{0,16}#[0-9a-f]{3,8}\b/i.test(fragment)) problems.push("Remove custom colors. Use ink, pen, red, green, or marker.");
if (/<(?:button|input|select|textarea)\b/i.test(markup.replace(/<section\b[^>]*class="(?:predict|play)"[^>]*>[\s\S]*?<\/section>/gi, ""))) problems.push('Put buttons in <section class="predict"> and sliders in <section class="play">.');
if (/<(?:select|textarea)\b|<input\b(?![^>]*type=["']?(?:range|checkbox)\b)/i.test(markup)) problems.push("Use only sliders, checkboxes, and buttons as controls.");
if (predict && !(answer < choices)) problems.push(`Set data-answer to a button position from 0 to ${choices - 1}.`);
if (lesson) {
  const sliders = (markup.match(/type=["']?range/gi) ?? []).length;
  if (sliders > 2) problems.push(`Use one slider, or two at most. It has ${sliders}.`);
  if (!predict) problems.push('Add a <section class="predict"> question.');
  if (!/class="play"/.test(markup)) problems.push('Add a <section class="play"> with the picture.');
  if (!/class="takeaway"/.test(markup)) problems.push('Add a <p class="takeaway"> sentence.');
}
const amounts = "one|two|three|four|many|more|less|fewer|no|zero|same|different|big|bigger|small|smaller|high|higher|low|lower";
const wording = [
  [/[\u2013\u2014]|&[mn]dash;/, "Replace the dash with a full stop or a comma"],
  [new RegExp(`(?:^|[.!?]\\s+)(?:${amounts})\\s[^,.!?:;]{1,40},\\s(?:${amounts})\\s[^,.!?:;]{1,40}(?=$|[.!?:;])`, "i"), "Replace the slogan with a full sentence that states the fact"],
  [/\bnot (?:just|only|merely)\b[^.!?]{1,80}\bbut\b/i, 'Replace "not just X, but Y" with a direct statement'],
  [/(?:^|[.!?]\s+)(?:The|And the) \w+\?\s+\S/, "Replace the question you answer yourself with a statement"],
  [/\b(?:crucial|delv(?:e|es|ing)|leverag(?:e|es|ing)|pivotal|seamless(?:ly)?|tapestry|testament|showcas(?:e|es|ing)|unlock(?:s|ing)?)\b/i, "Use a plainer word"],
];
const lines = markup.split(/<\/?(?:h[1-6]|p|li|td|th|button|summary|label|div|section|ol|ul|tr|table|details|svg|input|pre)\b[^>]*>/i).map(plain).filter(Boolean);
for (const line of lines) {
  for (const [pattern, advice] of wording) if (pattern.test(line)) problems.push(`${advice}: "${line}"`);
}
for (const script of scripts) {
  try {
    new Script(script);
  } catch (error) {
    problems.push(`Fix the script: ${error.message}`);
  }
}

let katex;
try {
  katex = createRequire(resolve(import.meta.dirname, "..", "..", "..", "runtime", "package.json"))("katex");
} catch {
  katex = undefined;
}
const decode = (tex) => tex.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const math = (whole, tex, displayMode) => {
  if (!katex) return whole;
  try {
    return katex.renderToString(decode(tex), { displayMode, output: "mathml", throwOnError: true });
  } catch (error) {
    problems.push(`Fix the equation: ${error.message}`);
    return whole;
  }
};
const body = fragment
  .split(/(<script\b[\s\S]*?<\/script>)/i)
  .map((part, index) => index % 2 ? part : part
    .replace(/\\\[([\s\S]*?)\\\]/g, (whole, tex) => math(whole, tex, true))
    .replace(/\\\(([\s\S]*?)\\\)/g, (whole, tex) => math(whole, tex, false)))
  .join("");
stop();

const fonts = [
  ["Caveat", "400 700", "caveat-400_700-latin.woff2"],
  ["Shantell Sans", "300 800", "shantell_sans-300_800-latin.woff2"],
  ["Newsreader", "400 700", "newsreader-400_700-latin.woff2"],
  ["JetBrains Mono", "400 600", "jetbrains_mono-400_600-latin.woff2"],
].filter(([family]) => family !== "JetBrains Mono" || /<(?:code|pre)\b/i.test(markup));
const faces = fonts.map(([family, weight, file]) =>
  `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/woff2;base64,${readFileSync(join(assets, "fonts", file), "base64")}) format("woff2"); }`).join("\n");
const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
${faces}
${readFileSync(join(assets, "notebook.css"), "utf8")}</style>
<script>
${readFileSync(join(assets, "notebook.js"), "utf8")}</script>
</head>
<body>
<main class="page">
<div class="top"><button class="theme" type="button"></button></div>
${body}
</main>
</body>
</html>
`;
mkdirSync(pages, { recursive: true });
writeFileSync(output, page);

const browser = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((path) => path && existsSync(path));
let checked = false;
if (browser) {
  const profile = mkdtempSync(join(tmpdir(), "pi-learn-lesson-"));
  const runs = Math.max(1, choices);
  for (let choice = 0; choice < runs; choice++) {
    const result = spawnSync(browser, [
      "--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`,
      "--virtual-time-budget=1500", "--dump-dom", `${pathToFileURL(output).href}#check${choice}`,
    ], { encoding: "utf8", timeout: 12000, maxBuffer: 32 * 1024 * 1024 });
    const verdict = result.stdout?.match(/<html[^>]*data-check="([^"]*)"/)?.[1];
    if (!verdict) break;
    if (verdict !== "ok") {
      problems.push(`The page breaks when used. ${verdict}`);
      break;
    }
    checked = choice === runs - 1;
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
stop();

console.log(`${checked ? "Built and tested" : "Built, but not tested in a browser"}: ${output}`);
if (!args.includes("--no-open")) {
  const opened = spawnSync(process.platform === "darwin" ? "open" : "xdg-open", [output], { stdio: "ignore" });
  console.log(opened.status === 0 ? "Opened in the browser." : `Open this file: ${output}`);
}
