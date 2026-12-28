import { createRequire } from "node:module";
import { resolve } from "node:path";
import { renderMath } from "../skills/notebook/scripts/build.mjs";

const { Marked } = createRequire(resolve(import.meta.dirname, "..", "runtime", "package.json"))("marked");
const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function equation(tex, display) {
  try {
    return renderMath(tex, display, false) ?? `<code>${escape(tex)}</code>`;
  } catch {
    return `<code>${escape(tex)}</code>`;
  }
}
const math = (name, level, start, rule, display) => ({
  name,
  level,
  start: (source) => source.search(start) < 0 ? undefined : source.search(start),
  tokenizer(source) {
    const match = rule.exec(source);
    return match ? { type: name, raw: match[0], tex: match[1].trim() } : undefined;
  },
  renderer: (token) => equation(token.tex, display),
});

const marked = new Marked({
  gfm: true,
  breaks: true,
  extensions: undefined,
  renderer: {
    html: ({ text }) => escape(text),
    image: ({ text }) => escape(text),
    link({ href, tokens }) {
      const words = this.parser.parseInline(tokens);
      return /^https?:\/\//i.test(href) ? `<a href="${escape(href)}" target="_blank" rel="noreferrer">${words}</a>` : words;
    },
  },
});
marked.use({
  extensions: [
    math("blockMath", "block", /\\\[|\$\$/, /^(?:\\\[|\$\$)([\s\S]+?)(?:\\\]|\$\$)(?:\n|$)/, true),
    math("inlineMath", "inline", /\\\(/, /^\\\(([\s\S]+?)\\\)/, false),
  ],
});

export const renderMarkdown = (text) => marked.parse(text);
export function renderPlain(text) {
  const [, quote, rest] = text.match(/^((?:> .*(?:\n|$))+)\n*([\s\S]*)$/) ?? [null, "", text];
  const lines = (part) => escape(part.trim()).replace(/\n/g, "<br>");
  return `${quote ? `<blockquote>${lines(quote.replace(/^> /gm, ""))}</blockquote>` : ""}${lines(rest)}`;
}
