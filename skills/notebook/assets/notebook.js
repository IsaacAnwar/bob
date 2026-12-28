const problems = [];
const drawings = new Map();
const WIDTH = 480;
const SQUARE = 20;
const embedded = window.parent !== window;
const hints = new URLSearchParams(location.hash.slice(1));
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v2.6M12 19v2.5M2.6 12h2.5M19 12h2.4M5.3 5.4l1.7 1.8M17 17l1.8 1.7M5.4 18.7L7.1 17M17 7l1.7-1.8"/>',
  moon: '<path d="M19.6 14.4A8.2 8.2 0 1 1 10.2 4a6.6 6.6 0 0 0 9.4 10.4z"/>',
  next: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  chat: '<path d="M5 5h14a1.500 1.500 0 0 1 1.500 1.500v9A1.500 1.500 0 0 1 19 17h-7l-4.500 3.500V17H5a1.500 1.500 0 0 1-1.500-1.500v-9A1.500 1.500 0 0 1 5 5z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  simple: '<path d="M5 7h14M5 12h9M5 17h5"/>',
  example: '<path d="M4.500 5.500h6v6h-6zM13.500 12.500h6v6h-6zM13.500 8.500h6M4.500 15.500h6"/>',
  why: '<path d="M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 17.500v.01"/><circle cx="12" cy="12" r="9"/>',
  pencil: '<path d="M4.500 19.500l1-4.200L16.300 4.500a1.800 1.800 0 0 1 2.500 0l.7.7a1.800 1.800 0 0 1 0 2.500L8.700 18.500zM14.200 6.600l3.200 3.200"/>',
  cross: '<path d="M7 7l10 10M17 7L7 17"/>',
  tick: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

function remember(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    return null;
  }
  return null;
}
function tell(message) {
  if (embedded) window.parent.postMessage({ bob: true, ...message }, "*");
}
function middle(element) {
  const area = element.getBoundingClientRect();
  return { x: area.left + area.width / 2, y: area.top };
}
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = document.querySelector(".theme");
  if (!button) return;
  const dark = theme === "dark";
  button.innerHTML = `${icon(dark ? "sun" : "moon")}<span>${dark ? "Light" : "Dark"} mode</span>`;
  button.setAttribute("aria-label", `Switch to ${dark ? "light" : "dark"} mode`);
}
setTheme(hints.get("theme") || remember("notebook-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

addEventListener("error", (event) => {
  problems.push(event.message);
  const note = document.createElement("p");
  note.className = "broken";
  note.textContent = "This page hit an error: " + event.message;
  (document.querySelector(".spread:not([hidden]) .words") || document.body).append(note);
});

function node(name, attributes, words) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (words !== undefined) element.textContent = words;
  return element;
}
function make(name, className, html = "") {
  const element = document.createElement(name);
  if (className) element.className = className;
  element.innerHTML = html;
  return element;
}
function paint(color) {
  if (color === true) return "var(--marker)";
  if (!["ink", "pen", "red", "green", "marker"].includes(color)) throw new Error(`Unknown notebook color "${color}". Use ink, pen, red, green, or marker.`);
  return `var(--${color})`;
}
function tint(color) {
  const full = paint(color);
  return color === true || color === "marker" ? full : `color-mix(in srgb, ${full} 18%, var(--page))`;
}
function known(...values) {
  if (!values.every(Number.isFinite)) throw new Error("A drawn value is not a finite number");
}
const straight = (x1, y1, x2, y2) => `M${x1} ${y1}L${x2} ${y2}`;
function prepare(selector, height, name) {
  const svg = document.querySelector(selector);
  if (!svg) throw new Error("No element matches " + selector);
  if (drawings.has(selector)) throw new Error(`${selector} already has a drawing. Give each picture its own svg.`);
  svg.classList.add("figure");
  svg.setAttribute("viewBox", `0 0 ${WIDTH} ${height}`);
  svg.setAttribute("role", "img");
  if (!svg.hasAttribute("aria-label")) svg.setAttribute("aria-label", name);
  return svg;
}
function writing(x, y, words, color, anchor) {
  return node("text", { x, y, "text-anchor": anchor, style: `fill: ${paint(color)}; paint-order: stroke; stroke: var(--stage); stroke-width: 5px; stroke-linejoin: round` }, words);
}
function ticks([low, high]) {
  const raw = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((size) => size * power).find((size) => size >= raw * 0.99);
  const values = [];
  for (let index = Math.ceil(low / step - 1e-9); index * step <= high + step * 1e-9; index++) values.push(Number((index * step).toPrecision(6)));
  return values;
}

function plot(selector, { x, y, xlabel = "", ylabel = "" }) {
  const svg = prepare(selector, 340, `${ylabel} against ${xlabel}`);
  const box = { left: 40, right: 460, top: 40, bottom: 280 };
  const px = (value) => box.left + ((value - x[0]) / (x[1] - x[0])) * (box.right - box.left);
  const py = (value) => box.bottom - ((value - y[0]) / (y[1] - y[0])) * (box.bottom - box.top);
  const clip = "clip-" + drawings.size;
  const defs = node("defs", {});
  const area = node("clipPath", { id: clip });
  area.append(node("rect", { x: box.left, y: box.top - 6, width: box.right - box.left, height: box.bottom - box.top + 6 }));
  defs.append(area);
  const frame = node("g", {});
  const shapes = node("g", { "clip-path": `url(#${clip})` });
  const marks = node("g", {});
  const floor = y[0] < 0 && y[1] > 0 ? py(0) : box.bottom;
  const halo = { style: "paint-order: stroke; stroke: var(--stage); stroke-width: 5px; stroke-linejoin: round" };
  for (const d of [straight(box.left, box.top - 10, box.left, box.bottom), straight(box.left, floor, box.right + 8, floor)]) {
    frame.append(node("path", { d, fill: "none", stroke: "var(--ink)", "stroke-width": 1.4, "stroke-linecap": "round" }));
  }
  for (const value of ticks(y)) {
    frame.append(node("line", { x1: box.left - 5, x2: box.left, y1: py(value), y2: py(value), stroke: "var(--ink)", "stroke-width": 1.4 }));
    frame.append(node("text", { x: box.left - 9, y: py(value) + 5, "text-anchor": "end", class: "tick", ...halo }, value));
  }
  for (const value of ticks(x)) {
    frame.append(node("line", { x1: px(value), x2: px(value), y1: box.bottom, y2: box.bottom + 5, stroke: "var(--ink)", "stroke-width": 1.4 }));
    frame.append(node("text", { x: px(value), y: box.bottom + 21, "text-anchor": "middle", class: "tick", ...halo }, value));
  }
  frame.append(node("text", { x: box.left - 10, y: 20, ...halo }, ylabel));
  frame.append(node("text", { x: box.right, y: box.bottom + 46, "text-anchor": "end", ...halo }, xlabel));
  svg.append(defs, frame, shapes, marks);

  const trace = (fn, from, to) => {
    let path = "";
    let drawing = false;
    for (let index = 0; index <= 300; index++) {
      const at = from + ((to - from) * index) / 300;
      const value = fn(at);
      if (!Number.isFinite(value)) { drawing = false; continue; }
      path += `${drawing ? "L" : "M"}${px(at).toFixed(1)} ${Math.max(-2000, Math.min(2000, py(value))).toFixed(1)}`;
      drawing = true;
    }
    return path;
  };
  const api = {
    clear() { shapes.replaceChildren(); marks.replaceChildren(); },
    curve(fn, color = "pen") { shapes.append(node("path", { d: trace(fn, x[0], x[1]), fill: "none", stroke: paint(color), "stroke-width": 2.6, "stroke-linejoin": "round", "stroke-linecap": "round" })); },
    area(fn, from, to, color = "marker") {
      known(from, to);
      const top = trace(fn, from, to);
      if (top) shapes.append(node("path", { d: `${top}L${px(to)} ${py(0)}L${px(from)} ${py(0)}Z`, fill: paint(color), opacity: 0.6 }));
    },
    line(x1, y1, x2, y2, color = "red") {
      known(x1, y1, x2, y2);
      shapes.append(node("line", { x1: px(x1), y1: py(y1), x2: px(x2), y2: py(y2), stroke: paint(color), "stroke-width": 2, "stroke-linecap": "round" }));
    },
    dot(atX, atY, label, color = "red") {
      known(atX, atY);
      marks.append(node("circle", { cx: px(atX), cy: Math.max(box.top, Math.min(box.bottom, py(atY))), r: 5.5, fill: paint(color), stroke: "var(--stage)", "stroke-width": 2 }));
      if (label !== undefined) api.text(atX, atY, label, color);
    },
    text(atX, atY, words, color = "ink") {
      known(atX, atY);
      const flip = px(atX) > 290;
      const spotY = Math.max(box.top + 8, Math.min(box.bottom - 14, py(atY) - 16));
      marks.append(writing(px(atX) + (flip ? -8 : 10), spotY, words, color, flip ? "end" : "start"));
    },
  };
  drawings.set(selector, api);
  return api;
}

function sketch(selector, { height = 280, name = "Sketch", width = WIDTH } = {}) {
  if (width !== WIDTH) throw new Error(`Every sketch is ${WIDTH} wide, so the lettering stays the same size. Change the height instead`);
  const svg = prepare(selector, height, name);
  const layer = node("g", {});
  svg.append(layer);
  const inside = (x, y) => {
    known(x, y);
    if (x < 0 || y < 0 || x > WIDTH || y > height) throw new Error(`Point ${x}, ${y} is outside the ${WIDTH} by ${height} sketch`);
  };
  const stroke = (d, color, fill = "none") => layer.append(node("path", { d, fill, stroke: paint(color), "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  const api = {
    clear() { layer.replaceChildren(); },
    box(x, y, w, h, label, color = "pen", fill) {
      inside(x, y); inside(x + w, y + h);
      layer.append(node("rect", { x, y, width: w, height: h, rx: 4, fill: fill ? tint(fill) : "var(--page)", stroke: paint(color), "stroke-width": 1.8 }));
      if (label !== undefined) layer.append(node("text", { x: x + w / 2, y: y + h / 2 + 6, "data-room": w - 8, "text-anchor": "middle" }, label));
    },
    circle(x, y, r, label, color = "pen", fill) {
      inside(x - r, y - r); inside(x + r, y + r);
      layer.append(node("circle", { cx: x, cy: y, r, fill: fill ? tint(fill) : "var(--page)", stroke: paint(color), "stroke-width": 1.8 }));
      if (label !== undefined) layer.append(node("text", { x, y: y + 6, "data-room": r * 2 - 6, "text-anchor": "middle" }, label));
    },
    line(x1, y1, x2, y2, color = "ink") { inside(x1, y1); inside(x2, y2); stroke(straight(x1, y1, x2, y2), color); },
    arrow(x1, y1, x2, y2, color = "ink") {
      inside(x1, y1); inside(x2, y2);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = (turn) => `M${x2} ${y2}L${x2 - 12 * Math.cos(angle + turn)} ${y2 - 12 * Math.sin(angle + turn)}`;
      stroke(straight(x1, y1, x2, y2) + head(0.5) + head(-0.5), color);
      layer.lastChild.dataset.tip = `${x2} ${y2}`;
    },
    text(x, y, words, color = "ink", anchor = "middle") { inside(x, y); layer.append(writing(x, y, words, color, anchor)); },
  };
  drawings.set(selector, api);
  return api;
}

function play(selector, draw) {
  if (typeof selector !== "string") throw new Error('Name the picture first, as in play("#fig1", ({ k }) => { ... })');
  const figure = document.querySelector(selector)?.closest("figure");
  if (!figure) throw new Error(`Put ${selector} inside a <figure> together with its sliders`);
  const inputs = [...figure.querySelectorAll("input")];
  const update = () => {
    drawings.get(selector)?.clear();
    const values = {};
    for (const input of inputs) {
      const range = input.type === "range";
      values[input.name] = range ? Number(input.value) : input.checked;
      if (!range) continue;
      input.style.setProperty("--at", `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
      input.parentElement.querySelector("output").textContent = input.value + (input.dataset.unit || "");
    }
    draw(values);
  };
  for (const input of inputs) {
    if (input.type === "range") input.before(document.createElement("output"));
    input.addEventListener("input", update);
  }
  update();
  return update;
}

const stage = { at: 0, spreads: [] };

function shrinkEquations(where) {
  for (const equation of where.querySelectorAll('math[display="block"]')) {
    equation.style.fontSize = "";
    const holder = equation.closest("p, .example, .words, .side");
    const edge = getComputedStyle(holder);
    const room = holder.clientWidth - parseFloat(edge.paddingLeft) - parseFloat(edge.paddingRight);
    const width = equation.getBoundingClientRect().width;
    if (width > room) equation.style.fontSize = `${Math.max(0.8, (1.15 * room * 0.98) / width).toFixed(3)}em`;
  }
}

function snapToLines(spread) {
  const words = spread.querySelector(".words");
  if (spread.classList.contains("test")) return;
  const row = parseFloat(getComputedStyle(document.body).getPropertyValue("--row"));
  for (const block of words.children) {
    if (block.matches(".note-line")) continue;
    block.style.marginBottom = "0px";
    const height = block.getBoundingClientRect().height;
    const rest = Math.ceil(height / row - 0.03) * row - height;
    block.style.marginBottom = `${Math.max(0, rest).toFixed(2)}px`;
  }
}

function settle(spread) {
  shrinkEquations(spread);
  snapToLines(spread);
  const side = spread.querySelector(".side");
  for (const picture of side.querySelectorAll("svg.figure")) {
    const outer = side.getBoundingClientRect();
    const inner = picture.getBoundingClientRect();
    const height = picture.viewBox.baseVal.height;
    const scale = Math.min(inner.width / WIDTH, inner.height / height);
    if (!scale) continue;
    picture.style.setProperty("--z", (Math.min(1.08, Math.max(13, Math.min(15, 14 * scale)) / (14 * scale))).toFixed(3));
    const square = SQUARE * scale;
    side.style.setProperty("--sq", `${square}px`);
    side.style.setProperty("--gx", `${(inner.left - outer.left + (inner.width - WIDTH * scale) / 2) % square}px`);
    side.style.setProperty("--gy", `${(inner.top - outer.top + side.scrollTop + (inner.height - height * scale) / 2) % square}px`);
  }
}

function arrange() {
  settle(stage.spreads[stage.at]);
  const bar = document.querySelector(".bar");
  bar.classList.remove("tight");
  bar.classList.toggle("tight", [...bar.querySelectorAll(".tab span")].some((name) => name.offsetParent && name.scrollWidth > name.clientWidth + 1));
}

function show(index) {
  const next = Math.max(0, Math.min(stage.spreads.length - 1, index));
  const spread = stage.spreads[next];
  spread.classList.remove("arrive");
  stage.spreads.forEach((each, position) => { each.hidden = position !== next; });
  for (const part of spread.querySelectorAll(".open, .words, .side")) part.scrollTop = 0;
  if (next !== stage.at) {
    void spread.offsetWidth;
    spread.classList.add("arrive");
  }
  stage.at = next;
  spread.dataset.seen = "yes";
  document.querySelectorAll(".tab").forEach((tab, position) => {
    if (position === next) tab.setAttribute("aria-current", "step");
    else tab.removeAttribute("aria-current");
    const done = stage.spreads[position].dataset.seen && position !== next && !tab.classList.contains("quiz");
    tab.querySelector("b").innerHTML = done ? icon("tick") : tab.classList.contains("quiz") ? "" : position + 1;
  });
  arrange();
  tell({ type: "step", step: next + 1, title: spread.dataset.tab, quiz: spread.classList.contains("test"), steps: stage.spreads.map((each) => ({ name: each.dataset.tab, seen: Boolean(each.dataset.seen) })) });
}

function build() {
  const parts = [...document.querySelectorAll("body > section")];
  const title = document.querySelector("body > h1");
  const goal = document.querySelector("body > .goal");
  const bar = make("header", "bar", '<nav class="tabs" aria-label="Steps"></nav><button class="theme" type="button"></button>');
  const main = make("main");
  parts.forEach((part, index) => {
    const quiz = part.classList.contains("test");
    const open = make("div", "open");
    const words = make("div", "words");
    const side = make("div", "side");
    const turn = make("footer", "turn", '<span class="gap"></span>');
    const heading = part.querySelector("h2")?.textContent;
    part.dataset.tab = quiz ? "Test" : part.dataset.tab || heading;
    if (quiz) {
      const questions = [...part.querySelectorAll(".question")];
      const half = Math.ceil(questions.length / 2);
      open.append(make("div", "intro", "<h2>Test yourself</h2><p>Every question comes from the steps you just read.</p>"));
      words.append(...questions.slice(0, half));
      side.append(...questions.slice(half));
      prepareTest(questions, turn);
    } else {
      side.append(...part.querySelectorAll(":scope > figure, :scope > .example, :scope > table, :scope > pre"));
      words.append(...part.childNodes);
      if (index === 0) words.prepend(title, goal);
      words.append(notesFor(index + 1));
    }
    for (const figure of side.querySelectorAll("figure")) {
      const inputs = figure.querySelectorAll("label, button");
      const caption = figure.querySelector("figcaption");
      if (!inputs.length && !caption) continue;
      const under = make("div", "under");
      figure.append(under);
      if (inputs.length) {
        const controls = make("div", "controls");
        controls.append(...inputs);
        under.append(controls);
      }
      if (caption) under.append(caption);
    }
    if (index > 0) {
      const back = make("button", "quiet-button back", `${icon("back")}Back`);
      back.addEventListener("click", () => show(index - 1));
      turn.prepend(back);
    }
    if (embedded && !quiz) {
      const stuck = make("button", "quiet-button stuck", `${icon("why")}I don't get this step`);
      stuck.addEventListener("click", () => tell({ type: "stuck", step: index + 1, title: heading, from: middle(stuck) }));
      turn.append(stuck);
    }
    if (index < parts.length - 1) {
      const following = parts[index + 1];
      const next = make("button", "pen-button next", `<span></span>${icon("next")}`);
      next.querySelector("span").textContent = following.classList.contains("test") ? "Take the test" : `Next: ${following.dataset.tab || following.querySelector("h2").textContent}`;
      next.addEventListener("click", () => show(index + 1));
      turn.append(next);
    }
    open.append(words, side);
    part.classList.add("spread");
    part.replaceChildren(open, turn);
    main.append(part);
    const tab = make("button", quiz ? "tab quiz" : "tab", "<b></b><span></span>");
    tab.type = "button";
    tab.querySelector("span").textContent = part.dataset.tab;
    tab.title = part.dataset.tab;
    tab.addEventListener("click", () => show(index));
    bar.querySelector(".tabs").append(tab);
  });
  document.body.prepend(bar, main);
  stage.spreads = parts;
}

function notesFor(step) {
  const notes = document.createElement("textarea");
  notes.className = "notes";
  notes.dataset.step = step;
  notes.rows = 1;
  notes.placeholder = "Add a note";
  notes.setAttribute("aria-label", `Your notes for step ${step}`);
  notes.maxLength = 4000;
  const key = `notes:${location.pathname}:${step}`;
  if (!embedded) notes.value = remember(key) || "";
  notes.addEventListener("input", () => {
    if (embedded) tell({ type: "note", step, text: notes.value });
    else remember(key, notes.value);
  });
  const line = make("div", "note-line", icon("pencil"));
  line.append(notes);
  return line;
}

function prepareTest(questions, turn) {
  const answers = [];
  const pips = make("div", "pips", questions.map(() => "<span></span>").join(""));
  pips.setAttribute("role", "img");
  const mark = () => {
    questions.forEach((question, position) => {
      const answer = answers[position];
      const pip = pips.children[position];
      const state = answer ? answer.right ? "right" : "wrong" : "";
      if (pip.className === state) return;
      pip.className = state;
      pip.innerHTML = answer ? icon(answer.right ? "tick" : "cross") : "";
    });
    pips.setAttribute("aria-label", `${answers.filter(Boolean).length} of ${questions.length} questions answered`);
  };
  mark();
  turn.prepend(pips);
  const finish = () => {
    if (answers.filter(Boolean).length < questions.length) return;
    const right = answers.filter((answer) => answer.right).length;
    const missed = answers.filter((answer) => !answer.right);
    const score = make("div", "score", `<strong>${right} of ${questions.length} correct</strong><span></span>`);
    score.setAttribute("role", "status");
    score.querySelector("span").textContent = missed.length
      ? `Read step ${[...new Set(missed.map((answer) => answer.step))].sort().join(" and step ")} again, then retry.`
      : "You understood every step.";
    const buttons = [];
    const retry = make("button", "quiet-button retry", "Retry the test");
    retry.addEventListener("click", () => {
      answers.length = 0;
      mark();
      score.remove();
      for (const button of buttons) button.remove();
      turn.classList.remove("scored");
      for (const question of questions) {
        question.classList.remove("missed");
        question.querySelector(".why").hidden = true;
        question.querySelector(".again").hidden = true;
        for (const choice of question.querySelectorAll(".choice")) { choice.disabled = false; choice.classList.remove("right", "wrong"); choice.querySelector(".icon")?.remove(); }
      }
      show(stage.at);
    });
    buttons.push(retry);
    if (embedded) {
      const talk = make("button", "pen-button talk", missed.length ? "Go over these with Bob" : "Ask Bob for harder questions");
      talk.addEventListener("click", () => tell({ type: "result", right, total: questions.length, missed, from: middle(talk) }));
      buttons.push(talk);
    }
    turn.classList.add("scored");
    pips.after(score);
    turn.append(...buttons);
  };
  questions.forEach((question, position) => {
    question.querySelector("p").dataset.number = position + 1;
    const why = question.querySelector(".why");
    const step = Number(question.dataset.step);
    const again = make("button", "quiet-button again", `Read step ${step} again`);
    again.type = "button";
    again.hidden = true;
    why.hidden = true;
    why.after(again);
    again.addEventListener("click", () => show(step - 1));
    const choices = [...question.querySelectorAll("button:not(.again)")];
    choices.forEach((choice, index) => {
      choice.classList.add("choice");
      choice.type = "button";
      choice.dataset.letter = "ABCDEF"[index];
      choice.addEventListener("click", () => {
        const answer = Number(question.dataset.answer);
        const correct = index === answer;
        const picked = choice.textContent.trim();
        const best = choices[answer].textContent.trim();
        if (!correct) {
          choice.classList.add("wrong");
          choice.insertAdjacentHTML("beforeend", icon("cross"));
        }
        choices[answer].classList.add("right");
        choices[answer].insertAdjacentHTML("beforeend", icon("tick"));
        question.classList.toggle("missed", !correct);
        for (const each of choices) each.disabled = true;
        why.hidden = false;
        again.hidden = correct;
        answers[position] = { right: correct, step, question: question.querySelector("p").textContent, picked, correct: best };
        mark();
        finish();
      });
    });
  });
}

function wordsIn(element) {
  const copy = element.cloneNode(true);
  for (const math of copy.querySelectorAll(".katex")) math.replaceWith(math.querySelector("annotation")?.textContent ?? math.textContent);
  for (const part of copy.querySelectorAll("li, p, h3, dt, dd, td, th, label, figcaption")) part.append(" ");
  return copy.textContent.replace(/\s+/g, " ").trim().slice(0, 600);
}

const ASKABLE = ".words > p, .words > ul, .words > ol, .words > .terms, .side > .example, .side > pre, .side > table, .under figcaption, .why";
const QUICK = [["simple", "Explain this more simply"], ["example", "Give me an example of this"], ["why", "Why is this true?"]];

function prepareAsking() {
  if (!embedded) return;
  const hint = make("div", "hint", `${icon("chat")}<span>Ask Bob</span>`);
  hint.hidden = true;
  hint.setAttribute("aria-hidden", "true");
  const asker = make("div", "asker", `<div class="field"><input type="text" maxlength="600" placeholder="Ask Bob about this" aria-label="Your question about this text" autocomplete="off"><button type="button" aria-label="Send">${icon("up")}</button></div><div class="quick">${QUICK.map(([name, words]) => `<button type="button">${icon(name)}${words}</button>`).join("")}</div>`);
  asker.hidden = true;
  asker.setAttribute("role", "dialog");
  asker.setAttribute("aria-label", "Ask Bob about this text");
  document.body.append(hint, asker);
  const input = asker.querySelector("input");
  let quote = "";
  let source = null;
  const cue = (name, more) => tell({ type: "cue", name, ...more });
  const note = { x: 0, y: 0 };

  const close = (refocus) => {
    if (asker.hidden) return;
    asker.hidden = true;
    input.value = "";
    source?.classList.remove("asking");
    if (refocus) source?.focus({ preventScroll: true });
    source = null;
    cue("gone");
  };
  const open = (words, area, block) => {
    close();
    quote = words;
    source = block;
    block?.classList.add("asking");
    hint.hidden = true;
    asker.hidden = false;
    const below = area.bottom + 14;
    const top = below + asker.offsetHeight < innerHeight - 8 ? below : Math.max(8, area.top - asker.offsetHeight - 14);
    asker.style.left = `${Math.max(12, Math.min(innerWidth - asker.offsetWidth - 12, area.left))}px`;
    asker.style.top = `${Math.min(top, innerHeight - asker.offsetHeight - 8)}px`;
    asker.classList.toggle("above", asker.offsetTop < area.top);
    const roomy = asker.offsetLeft + asker.offsetWidth + 84 < innerWidth;
    note.x = asker.offsetLeft + asker.offsetWidth + (roomy ? 42 : -40);
    note.y = asker.offsetTop + (roomy ? 46 : -34);
    cue("open", note);
    if (block) input.focus({ preventScroll: true });
  };
  const send = (question) => {
    tell({ type: "ask", words: quote, question, from: note });
    getSelection().removeAllRanges();
    close();
  };
  const sendTyped = () => send(input.value.trim() || QUICK[0][1]);
  asker.querySelector(".field button").addEventListener("click", sendTyped);
  input.addEventListener("input", () => cue("type", { length: input.value.length }));
  input.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.isComposing) sendTyped(); });
  asker.querySelectorAll(".quick button").forEach((button, index) => button.addEventListener("click", () => send(QUICK[index][1])));

  for (const block of document.querySelectorAll(ASKABLE)) {
    block.classList.add("askable");
    block.tabIndex = 0;
    block.setAttribute("aria-description", "Press Enter to ask Bob about this");
    block.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch" || !asker.hidden) return;
      hint.hidden = false;
      const area = block.getBoundingClientRect();
      hint.style.left = `${Math.max(8, area.right - hint.offsetWidth)}px`;
      hint.style.top = `${Math.min(innerHeight - 98, area.bottom - 6)}px`;
      cue("hover", { x: hint.offsetLeft + 21, y: hint.offsetTop + 13 });
    });
    block.addEventListener("pointerleave", () => { hint.hidden = true; if (asker.hidden) cue("gone"); });
    block.addEventListener("click", (event) => {
      if (event.target.closest("a, button, input, label") || !getSelection().isCollapsed) return;
      event.stopPropagation();
      if (source === block) close();
      else open(wordsIn(block), block.getBoundingClientRect(), block);
    });
    block.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.target !== block) return;
      event.preventDefault();
      open(wordsIn(block), block.getBoundingClientRect(), block);
    });
  }
  addEventListener("pointerup", (event) => {
    if (asker.contains(event.target)) return;
    setTimeout(() => {
      const selection = getSelection();
      const words = selection.toString().replace(/\s+/g, " ").trim();
      if (words.length < 3 || !selection.anchorNode?.parentElement?.closest(".spread")) return;
      open(words.slice(0, 600), selection.getRangeAt(0).getBoundingClientRect(), null);
    });
  });
  addEventListener("pointerdown", (event) => { if (!asker.contains(event.target) && !source?.contains(event.target)) close(); });
  addEventListener("keydown", (event) => { if (event.key === "Escape") close(true); });
  addEventListener("scroll", () => { if (!hint.hidden) cue("gone"); hint.hidden = true; close(); }, true);
  addEventListener("resize", () => close());
}

function prepareTabs() {
  const tabs = document.querySelector(".tabs");
  const glide = make("div", "glide");
  tabs.prepend(glide);
  for (const tab of tabs.querySelectorAll(".tab")) {
    tab.addEventListener("pointerenter", () => {
      glide.classList.toggle("fresh", glide.style.opacity !== "1");
      glide.style.width = `${tab.offsetWidth}px`;
      glide.style.transform = `translateX(${tab.offsetLeft}px)`;
      void glide.offsetWidth;
      glide.style.opacity = "1";
    });
  }
  tabs.addEventListener("pointerleave", () => { glide.style.opacity = "0"; });
}

addEventListener("DOMContentLoaded", () => {
  build();
  setTheme(document.documentElement.dataset.theme);
  document.querySelector(".theme").addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    remember("notebook-theme", theme);
    setTheme(theme);
    tell({ type: "theme", theme });
  });
  addEventListener("message", (event) => {
    if (event.source !== window.parent || !event.data?.bob) return;
    if (event.data.theme) setTheme(event.data.theme);
    if (event.data.flight) document.documentElement.dataset.flight = "yes";
    if (event.data.step) show(event.data.step - 1);
    for (const [step, text] of Object.entries(event.data.notes ?? {})) {
      const notes = document.querySelector(`.notes[data-step="${Number(step)}"]`);
      if (notes) notes.value = String(text);
    }
  });
  addEventListener("keydown", (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (event.key === "ArrowRight") show(stage.at + 1);
    if (event.key === "ArrowLeft") show(stage.at - 1);
  });
  prepareTabs();
  prepareAsking();
  show((Number(hints.get("step")) || 1) - 1);
  arrange();
  let size = "";
  new ResizeObserver(([entry]) => {
    const next = `${entry.contentRect.width}x${entry.contentRect.height}`;
    if (next === size) return;
    size = next;
    arrange();
  }).observe(document.querySelector("main"));
  document.fonts.ready.then(arrange);
  tell({ type: "ready" });
  if (hints.has("check")) Promise.all([...document.fonts].map((font) => font.load())).then(check);
});

function checkLabels(where) {
  for (const arrow of where.querySelectorAll("path[data-tip]")) {
    const [x, y] = arrow.dataset.tip.split(" ").map(Number);
    for (const label of arrow.ownerSVGElement.querySelectorAll("text")) {
      const box = label.getBBox();
      if (x > box.x - 2 && x < box.x + box.width + 2 && y > box.y + 1 && y < box.y + box.height - 1) problems.push(`An arrow runs into the label "${label.textContent}". End it at least 12 away from the words`);
    }
  }
  for (const label of where.querySelectorAll("svg.figure text")) {
    const size = label.getBBox();
    const view = label.ownerSVGElement.viewBox.baseVal;
    if (size.width > Number(label.dataset.room ?? Infinity)) problems.push(`The label "${label.textContent}" is ${Math.ceil(size.width)} wide and does not fit its shape`);
    if (size.x < -4 || size.x + size.width > view.width + 4 || size.y < -4 || size.y + size.height > view.height + 4) problems.push(`The label "${label.textContent}" runs off the picture`);
  }
}

function check() {
  stage.spreads.forEach((spread, index) => {
    show(index);
    const name = spread.classList.contains("test") ? "The test" : `Step ${index + 1}`;
    for (const input of spread.querySelectorAll('input[type="range"]')) {
      const start = input.value;
      for (const value of [input.min || 0, input.max || 100, start]) {
        input.value = value;
        input.dispatchEvent(new Event("input"));
        checkLabels(spread);
      }
    }
    for (const button of spread.querySelectorAll(".controls button, .controls input[type=checkbox]")) { button.click(); checkLabels(spread); button.click(); }
    checkLabels(spread);
    if (spread.scrollWidth > spread.clientWidth + 1) problems.push(`${name} is wider than the screen`);
    if (!spread.classList.contains("test")) {
      for (const [selector, place] of [[".words", "text"], [".side", "right side"]]) {
        const part = spread.querySelector(selector);
        if (part.scrollHeight > part.clientHeight * 1.4) problems.push(`${name}: the ${place} is too long for one screen. Shorten it or move part of it into its own step`);
      }
    }
    for (const equation of spread.querySelectorAll("math")) {
      const holder = equation.closest(".words, .example, .side");
      if (equation.getBoundingClientRect().right > holder.getBoundingClientRect().right + 1) problems.push(`${name} has an equation that is too wide for the page. Use shorter names or split it`);
    }
  });
  const questions = [...document.querySelectorAll(".question")];
  questions.forEach((question, index) => {
    const answer = Number(question.dataset.answer);
    question.querySelectorAll(".choice")[index === 0 ? (answer === 0 ? 1 : 0) : answer].click();
  });
  if (questions.length && !document.querySelector(".score")) problems.push("The test does not show a score");
  document.querySelector(".retry")?.click();
  const before = document.documentElement.dataset.theme;
  document.querySelector(".theme").click();
  if (document.documentElement.dataset.theme === before) problems.push("The light and dark button does nothing");
  document.querySelector(".theme").click();
  document.documentElement.dataset.check = problems.length ? "problem: " + [...new Set(problems)].slice(0, 6).join(" | ") : "ok";
}
