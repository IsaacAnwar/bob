import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Script } from "node:vm";

const assets = resolve(import.meta.dirname, "..", "assets");
export const pagesFolder = () => resolve(process.env.PI_LEARN_LESSONS || join(homedir(), "Lessons"));
export const isSlug = (slug) => /^[a-z0-9][a-z0-9-]{0,79}$/.test(slug);
const sourcePath = (slug) => join(pagesFolder(), "source", `${slug}.html`);

const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const withoutMath = (html) => html.replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g, " x ");
const countWords = (html) => plain(withoutMath(html)).split(" ").filter(Boolean).length;
const decode = (tex) => tex.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

let katex;
try {
  katex = createRequire(resolve(import.meta.dirname, "..", "..", "..", "runtime", "package.json"))("katex");
} catch {
  katex = undefined;
}
export function renderMath(tex, displayMode, throwOnError = true) {
  if (!katex) return undefined;
  return katex.renderToString(decode(tex), { displayMode, output: "mathml", throwOnError });
}

const amounts = "one|two|three|four|many|more|less|fewer|no|zero|same|different|big|bigger|small|smaller|high|higher|low|lower";
const wording = [
  [/[\u2013\u2014]|&[mn]dash;/, "Replace the dash with a full stop or a comma"],
  [new RegExp(`(?:^|[.!?]\\s+)(?:${amounts})\\s[^,.!?:;]{1,40},\\s(?:${amounts})\\s[^,.!?:;]{1,40}(?=$|[.!?:;])`, "i"), "Replace the slogan with a full sentence that states the fact"],
  [/\bnot (?:just|only|merely)\b[^.!?]{1,80}\bbut\b/i, 'Replace "not just X, but Y" with a direct statement'],
  [/(?:^|[.!?]\s+)(?:The|And the) \w+\?\s+\S/, "Replace the question you answer yourself with a statement"],
  [/\b(?:crucial|delv(?:e|es|ing)|leverag(?:e|es|ing)|pivotal|seamless(?:ly)?|tapestry|testament|showcas(?:e|es|ing)|unlock(?:s|ing)?)\b/i, "Use a plainer word"],
];
const wholeSections = (markup) => [...markup.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/gi)].map(([, attributes, content]) => ({ attributes, content }));
const attribute = (attributes, name) => attributes.match(new RegExp(`\\b${name}=["']([^"']*)["']`))?.[1];

export function reviewSource(html, kind = "lesson") {
  const problems = [];
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
  const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
  const sections = wholeSections(markup);
  const steps = sections.filter(({ attributes }) => /class=["']step["']/.test(attributes));
  const tests = sections.filter(({ attributes }) => /class=["']test["']/.test(attributes));
  const lesson = kind === "lesson";

  if (!plain(markup.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "")) problems.push("Start with an <h1> title.");
  if (!/<p class="goal">/.test(markup)) problems.push('Add <p class="goal"> after the title. Say what the learner will be able to do.');
  if (/<!doctype|<html\b|<head\b|<body\b/i.test(html)) problems.push("Write only the page content. The notebook adds the document around it.");
  if (/<a\b(?![^>]*\shref=["']https:\/\/)/i.test(markup)) problems.push("Give every link a full https:// address.");
  if (/(?:src|href)=["']?(?:https?:)?\/\/|@import|\bfetch\(|import\(|<link\b|<iframe\b|<script\b[^>]*\bsrc=/i.test(html.replace(/<a\b[^>]*>/gi, ""))) problems.push("Remove anything loaded from the web or another file.");
  if (/<style\b|\sstyle=|\.style\b|\.cssText\b/i.test(html)) problems.push("Remove custom styles. Use the notebook parts.");
  if (/\b(?:rgba?|hsla?|oklch)\(|(?:fill|stroke|color|background)\b[^;\n]{0,16}#[0-9a-f]{3,8}\b/i.test(html)) problems.push("Remove custom colors. Use ink, pen, red, green, or marker.");
  if (/<(?:select|textarea)\b|<input\b(?![^>]*type=["']?(?:range|checkbox)\b)/i.test(markup)) problems.push("Use only sliders, checkboxes, and buttons as controls.");

  const allowed = lesson ? [3, 7] : [1, 5];
  if (steps.length < allowed[0] || steps.length > allowed[1]) problems.push(`Write ${allowed[0]} to ${allowed[1]} <section class="step"> parts. There are ${steps.length}.`);
  steps.forEach(({ attributes, content }, index) => {
    const name = `Step ${index + 1}`;
    const tab = attribute(attributes, "data-tab");
    if (!tab || tab.length > 20) problems.push(`${name}: give the section a data-tab name of 20 letters or fewer.`);
    if (!/<h2\b/i.test(content)) problems.push(`${name}: add an <h2> heading.`);
    if (!/<figure\b|class="example"|<table\b/i.test(content)) problems.push(`${name}: the right page is empty. Add a <figure>, a <div class="example">, or a <table>.`);
    if ((content.match(/<figure\b/gi) ?? []).length > 1) problems.push(`${name}: use one <figure>. Move the other to its own step.`);
    const left = countWords(content.replace(/<(figure|table|pre)\b[\s\S]*?<\/\1>|<div class="example">[\s\S]*?<\/div>/gi, ""));
    if (left < (lesson ? 45 : 20)) problems.push(`${name}: the left page has only ${left} words. Explain the idea to someone who has never seen it.`);
    if (left > 170) problems.push(`${name}: the left page has ${left} words. Keep it under 170 or split the step.`);
    const key = countWords(content.match(/<p class="key">([\s\S]*?)<\/p>/)?.[1] ?? "");
    if (key > 24) problems.push(`${name}: the key line has ${key} words. Say the point in 24 or fewer.`);
    if (/data-answer=/.test(content)) problems.push(`${name}: move the question into the test at the end. Steps only teach.`);
  });
  if (lesson) {
    if (steps[0] && !/<dfn\b|class="terms"/.test(steps[0].content)) problems.push("Step 1: define the new words with <dfn> or a terms list.");
    if (!steps.some(({ content }) => /class="example"/.test(content))) problems.push('Add at least one worked example with real numbers in a <div class="example">.');
    const pictured = steps.filter(({ content }) => /<figure\b/.test(content)).length;
    if (pictured < steps.length / 2) problems.push(`Only ${pictured} of ${steps.length} steps have a picture. Add a <figure> to at least half of them. A step can have a figure and an example.`);
    if (tests.length !== 1 || sections.at(-1) !== tests[0]) problems.push('End with one <section class="test">.');
  }
  const questions = [...(tests[0]?.content ?? "").matchAll(/<div class="question"([^>]*)>([\s\S]*?)<\/div>/gi)];
  if (tests.length && (questions.length < 3 || questions.length > 6)) problems.push(`Write 3 to 6 questions in the test. There are ${questions.length}.`);
  questions.forEach(([, attributes, content], index) => {
    const choices = (content.match(/<button\b/gi) ?? []).length;
    const answer = attribute(attributes, "data-answer");
    const step = Number(attribute(attributes, "data-step"));
    if (choices < 2 || choices > 4) problems.push(`Question ${index + 1}: give 2 to 4 choices.`);
    if (!/^\d+$/.test(answer ?? "") || Number(answer) >= choices) problems.push(`Question ${index + 1}: set data-answer to a choice position from 0 to ${choices - 1}.`);
    if (!(step >= 1 && step <= steps.length)) problems.push(`Question ${index + 1}: set data-step to the step that teaches the answer.`);
    if (!/<p class="why">/.test(content)) problems.push(`Question ${index + 1}: add <p class="why"> with the reason.`);
  });
  if (questions.length > 2 && new Set(questions.map(([, attributes]) => attribute(attributes, "data-answer"))).size === 1) problems.push("Vary which choice is right in the test.");

  const lines = markup.split(/<\/?(?:h[1-6]|p|li|td|th|dt|dd|button|summary|label|div|section|ol|ul|dl|tr|table|figure|figcaption|svg|input|pre)\b[^>]*>/i).map(plain).filter(Boolean);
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
  return problems;
}

const font = (family, weight, file) =>
  `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/woff2;base64,${readFileSync(join(assets, "fonts", file), "base64")}) format("woff2"); }`;

function assemble(html, problems) {
  const math = (whole, tex, displayMode) => {
    try {
      return renderMath(tex, displayMode) ?? whole;
    } catch (error) {
      problems.push(`Fix the equation: ${error.message}`);
      return whole;
    }
  };
  const body = html
    .split(/(<script\b[\s\S]*?<\/script>)/i)
    .map((part, index) => index % 2 ? part.replace(/^(<script\b[^>]*>)([\s\S]*)(<\/script>)$/i, "$1{$2\n}$3") : part
      .replace(/<a\b[^>]*\shref=["'](https:\/\/[^"']+)["'][^>]*>/gi, '<a href="$1" target="_blank" rel="noopener noreferrer">')
      .replace(/\\\[([\s\S]*?)\\\]/g, (whole, tex) => math(whole, tex, true))
      .replace(/\\\(([\s\S]*?)\\\)/g, (whole, tex) => math(whole, tex, false)))
    .join("");
  const faces = [
    font("Instrument Sans", "400 700", "instrument_sans-400_700-latin.woff2"),
    font("Newsreader", "400 700", "newsreader-400_700-latin.woff2"),
    ...(/<(?:code|pre)\b/i.test(html) ? [font("JetBrains Mono", "400 600", "jetbrains_mono-400_600-latin.woff2")] : []),
  ].join("\n");
  const asset = (name) => readFileSync(join(assets, name), "utf8");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titleOf(html)}</title>
<style>
${faces}
${asset("paper.css")}${asset("notebook.css")}</style>
<script>
${asset("notebook.js")}</script>
</head>
<body>
${body}
</body>
</html>
`;
}

const browser = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((path) => path && existsSync(path));

async function tryInBrowser(file) {
  if (!browser) return undefined;
  const profile = mkdtempSync(join(tmpdir(), "bob-page-"));
  try {
    const html = await new Promise((done) => {
      execFile(browser, [
        "--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, "--window-size=1068,890",
        "--virtual-time-budget=3000", "--dump-dom", `${pathToFileURL(file).href}#check`,
      ], { encoding: "utf8", timeout: 15000, maxBuffer: 32 * 1024 * 1024 }, (_error, stdout) => done(stdout ?? ""));
    });
    return html.match(/<html[^>]*data-check="([^"]*)"/)?.[1]?.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

export const titleOf = (html) => plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
export function readSource(slug) {
  return existsSync(sourcePath(slug)) ? readFileSync(sourcePath(slug), "utf8") : undefined;
}
export function listPages() {
  const folder = pagesFolder();
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith(".html") && isSlug(name.slice(0, -5)))
    .map((name) => {
      const slug = name.slice(0, -5);
      const changed = statSync(join(folder, name)).mtimeMs;
      return { slug, title: titleOf(readSource(slug) ?? "") || slug.replaceAll("-", " "), changed: Math.round(changed) };
    })
    .sort((a, b) => b.changed - a.changed);
}

export async function buildPage({ slug, html, kind = "lesson" }) {
  if (!isSlug(slug)) return { problems: ["Use lowercase letters, numbers, and hyphens in the slug."] };
  mkdirSync(join(pagesFolder(), "source"), { recursive: true });
  writeFileSync(sourcePath(slug), html);
  const problems = reviewSource(html, kind);
  const page = assemble(html, problems);
  if (problems.length) return { problems };
  const draft = join(pagesFolder(), "source", `.${slug}.draft.html`);
  writeFileSync(draft, page);
  let verdict;
  try {
    verdict = await tryInBrowser(draft);
  } finally {
    rmSync(draft, { force: true });
  }
  if (verdict !== undefined && verdict !== "ok") return { problems: verdict.replace(/^problem: /, "").split(" | ") };
  const output = join(pagesFolder(), `${slug}.html`);
  writeFileSync(output, page);
  return { problems: [], output, tested: verdict === "ok", title: titleOf(html) };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const args = process.argv.slice(2);
  const file = args.find((arg) => !arg.startsWith("--"));
  if (!file) {
    console.error("Usage: node build.mjs <content.html> [--sheet]");
    process.exit(1);
  }
  const result = await buildPage({ slug: basename(file, ".html"), html: readFileSync(file, "utf8"), kind: args.includes("--sheet") ? "sheet" : "lesson" });
  if (result.problems.length) {
    console.error(result.problems.map((problem) => `- ${problem}`).join("\n"));
    process.exit(1);
  }
  console.log(`${result.tested ? "Built and tested" : "Built, but not tested in a browser"}: ${result.output}`);
}
