import { Container, Editor } from "@earendil-works/pi-tui";

const JOINER = "‍";
const CONCEAL = "\x1b[8m";
const REVEAL = "\x1b[28m";
const FAKE_CURSOR_START = "\x1b_pi:fc\x07";
const FAKE_CURSOR_END = "\x1b_pi:/fc\x07";
const MATH_CHAR = /[\\$()[\]{}^_=<>+*/|&~-]|[\p{Sm}²³¹·Ͱ-Ͽἀ-῿⁰-₟℀-⅏\u{1d400}-\u{1d7ff}]/u;
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const PATCHED = Symbol.for("pi-learn.tformula.plainEditor");

type Render = (width: number) => string[];
type Patchable = Record<symbol, boolean>;

function escapeLength(line: string, start: number) {
  const kind = line[start + 1];
  if (kind === "[") {
    let index = start + 2;
    while (index < line.length) {
      const code = line.charCodeAt(index++);
      if (code >= 0x40 && code <= 0x7e) return index - start;
    }
    return line.length - start;
  }
  if (kind === "]" || kind === "_" || kind === "P" || kind === "^") {
    for (let index = start + 2; index < line.length; index++) {
      if (line[index] === "\x07") return index + 1 - start;
      if (line[index] === "\x1b" && line[index + 1] === "\\") return index + 2 - start;
    }
    return line.length - start;
  }
  return kind === undefined ? 1 : 2;
}

function concealAfterSgr(sequence: string, concealed: boolean) {
  if (!sequence.startsWith("\x1b[") || !sequence.endsWith("m")) return concealed;
  const params = sequence.slice(2, -1);
  if (params === "") return false;
  const values = params.split(";");
  for (let index = 0; index < values.length; index++) {
    if (values[index].includes(":")) continue;
    const value = Number(values[index] || "0");
    if (value === 38 || value === 48 || value === 58) {
      const mode = values[index + 1];
      index += mode === "5" ? 2 : mode === "2" ? 4 : 0;
    } else if (value === 0 || value === 28) {
      concealed = false;
    } else if (value === 8) {
      concealed = true;
    }
  }
  return concealed;
}

export function shieldEditorLine(line: string) {
  let output = "";
  let inFakeCursor = false;
  let concealed = false;
  let index = 0;
  while (index < line.length) {
    if (line[index] === "\x1b") {
      const sequence = line.slice(index, index + escapeLength(line, index));
      if (sequence === FAKE_CURSOR_START) inFakeCursor = true;
      else if (sequence === FAKE_CURSOR_END) inFakeCursor = false;
      else concealed = concealAfterSgr(sequence, concealed);
      output += sequence;
      index += sequence.length;
      continue;
    }

    if (line[index] === " " && !inFakeCursor && !concealed) {
      let end = index;
      while (line[end] === " ") end++;
      output += CONCEAL + line.slice(index, end) + REVEAL;
      index = end;
      continue;
    }

    const char = String.fromCodePoint(line.codePointAt(index)!);
    index += char.length;
    output += char;
    if (MATH_CHAR.test(char) && !PICTOGRAPHIC.test(char) && line[index] !== JOINER) output += JOINER;
  }
  return output;
}

function shieldRender(render: Render, self: unknown, width: number) {
  return render.call(self, width).map(shieldEditorLine);
}

function shieldEditorInstance(editor: { render: Render } & Patchable) {
  if (Object.prototype.hasOwnProperty.call(editor, PATCHED)) return;
  let render = editor.render;
  Object.defineProperty(editor, "render", {
    configurable: true,
    get: () => (width: number) => shieldRender(render, editor, width),
    set: (next: Render) => {
      render = next;
    },
  });
  editor[PATCHED] = true;
}

export default function () {
  const editorPrototype = Editor.prototype as typeof Editor.prototype & Patchable;
  if (editorPrototype[PATCHED]) return;

  const render = editorPrototype.render;
  editorPrototype.render = function (width: number) {
    return shieldRender(render, this, width);
  };
  editorPrototype[PATCHED] = true;

  const containerPrototype = Container.prototype as typeof Container.prototype & Patchable;
  const addChild = containerPrototype.addChild;
  containerPrototype.addChild = function (component) {
    if (component instanceof Editor) shieldEditorInstance(component as unknown as { render: Render } & Patchable);
    return addChild.call(this, component);
  };
  containerPrototype[PATCHED] = true;
}
