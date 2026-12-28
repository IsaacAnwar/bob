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
  return node("text", { x, y, "text-anchor": anchor, "font-size": 15, style: `fill: ${paint(color)}; paint-order: stroke; stroke: var(--paper); stroke-width: 6px; stroke-linejoin: round` }, words);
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
  const halo = { style: "paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round" };
  for (const d of [straight(box.left, box.top - 10, box.left, box.bottom), straight(box.left, floor, box.right + 8, floor)]) {
    frame.append(node("path", { d, fill: "none", stroke: "var(--ink)", "stroke-width": 1.4, "stroke-linecap": "round" }));
  }
  for (const value of ticks(y)) {
    frame.append(node("line", { x1: box.left - 5, x2: box.left, y1: py(value), y2: py(value), stroke: "var(--ink)", "stroke-width": 1.4 }));
    frame.append(node("text", { x: box.left - 9, y: py(value) + 5, "text-anchor": "end", "font-size": 13, ...halo }, value));
  }
  for (const value of ticks(x)) {
    frame.append(node("line", { x1: px(value), x2: px(value), y1: box.bottom, y2: box.bottom + 5, stroke: "var(--ink)", "stroke-width": 1.4 }));
    frame.append(node("text", { x: px(value), y: box.bottom + 21, "text-anchor": "middle", "font-size": 13, ...halo }, value));
  }
  frame.append(node("text", { x: box.left - 10, y: 20, "font-size": 14, ...halo }, ylabel));
  frame.append(node("text", { x: box.right, y: box.bottom + 46, "text-anchor": "end", "font-size": 14, ...halo }, xlabel));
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
      marks.append(node("circle", { cx: px(atX), cy: Math.max(box.top, Math.min(box.bottom, py(atY))), r: 5.5, fill: paint(color), stroke: "var(--paper)", "stroke-width": 2 }));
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
      layer.append(node("rect", { x, y, width: w, height: h, rx: 4, fill: fill ? paint(fill) : "var(--paper)", stroke: paint(color), "stroke-width": 1.8 }));
      if (label !== undefined) layer.append(node("text", { x: x + w / 2, y: y + h / 2 + 6, "data-room": w - 8, "text-anchor": "middle", "font-size": 15 }, label));
    },
    circle(x, y, r, label, color = "pen", fill) {
      inside(x - r, y - r); inside(x + r, y + r);
      layer.append(node("circle", { cx: x, cy: y, r, fill: fill ? paint(fill) : "var(--paper)", stroke: paint(color), "stroke-width": 1.8 }));
      if (label !== undefined) layer.append(node("text", { x, y: y + 6, "data-room": r * 2 - 6, "text-anchor": "middle", "font-size": 15 }, label));
    },
    line(x1, y1, x2, y2, color = "ink") { inside(x1, y1); inside(x2, y2); stroke(straight(x1, y1, x2, y2), color); },
    arrow(x1, y1, x2, y2, color = "ink") {
      inside(x1, y1); inside(x2, y2);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = (turn) => `M${x2} ${y2}L${x2 - 12 * Math.cos(angle + turn)} ${y2 - 12 * Math.sin(angle + turn)}`;
      stroke(straight(x1, y1, x2, y2) + head(0.5) + head(-0.45), color);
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

const lineNow = () => parseFloat(document.body.style.getPropertyValue("--line")) || 32;

function shrinkEquations(where) {
  for (const equation of where.querySelectorAll('math[display="block"]')) {
    equation.style.fontSize = "";
    const holder = equation.closest("p, .example, .words, .side");
    const edge = getComputedStyle(holder);
    const room = holder.clientWidth - parseFloat(edge.paddingLeft) - parseFloat(edge.paddingRight);
    const width = equation.getBoundingClientRect().width;
    if (width > room) equation.style.fontSize = `${Math.max(0.8, (1.25 * room * 0.98) / width).toFixed(3)}em`;
  }
}

function fitType() {
  const main = document.querySelector("main");
  if (matchMedia("(max-width: 820px)").matches) {
    document.body.style.setProperty("--line", "30px");
    return;
  }
  const steps = stage.spreads.filter((spread) => !spread.classList.contains("test"));
  const column = main.clientWidth / 2 - 122;
  let low = 28;
  let high = Math.max(low, Math.min(44, Math.floor(column / 11.4)));
  main.classList.add("measuring");
  while (low < high) {
    const line = Math.ceil((low + high) / 2);
    document.body.style.setProperty("--line", `${line}px`);
    const fits = steps.every((spread) => [...spread.children].every((half) => half.offsetHeight <= main.clientHeight));
    if (fits) low = line;
    else high = line - 1;
  }
  document.body.style.setProperty("--line", `${low}px`);
  main.classList.remove("measuring");
}

function settleGrid(spread) {
  const line = lineNow();
  shrinkEquations(spread);
  for (const element of spread.querySelectorAll('.words > .katex, .words > p:has(math[display="block"])')) {
    element.style.paddingBottom = "0px";
    const height = element.getBoundingClientRect().height;
    element.style.paddingBottom = `${(Math.ceil(height / line - 0.04) * line - height).toFixed(2)}px`;
  }
  const notes = spread.querySelector(".notes");
  if (notes) {
    notes.hidden = false;
    notes.style.maxHeight = "";
    const lines = Math.floor((notes.clientHeight + 1) / line);
    notes.hidden = lines < 2 && !notes.value;
    notes.style.maxHeight = `${Math.max(2, lines) * line}px`;
  }
  const side = spread.querySelector(".side");
  const picture = side?.querySelector("svg.figure");
  if (!picture) return;
  const outer = side.getBoundingClientRect();
  const inner = picture.getBoundingClientRect();
  const scale = Math.min(inner.width / WIDTH, inner.height / picture.viewBox.baseVal.height);
  if (!scale) return;
  const square = SQUARE * scale;
  side.style.setProperty("--sq", `${square}px`);
  side.style.setProperty("--gx", `${(inner.left - outer.left + (inner.width - WIDTH * scale) / 2) % square}px`);
  side.style.setProperty("--gy", `${(inner.top - outer.top) % square}px`);
}

function placeNumber() {
  const heading = stage.spreads[0]?.querySelector("h2");
  if (stage.at === 0 && heading) stage.spreads[0].querySelector(".number").style.top = `${heading.offsetTop}px`;
}

function arrange() {
  fitType();
  settleGrid(stage.spreads[stage.at]);
  placeNumber();
  const bar = document.querySelector(".bar");
  bar.classList.remove("tight");
  const names = [...bar.querySelectorAll(".tab span")];
  bar.classList.toggle("tight", names.some((name) => name.scrollWidth > name.clientWidth + 1 && name.offsetParent));
}

function show(index) {
  const next = Math.max(0, Math.min(stage.spreads.length - 1, index));
  const spread = stage.spreads[next];
  spread.classList.remove("arrive", "back");
  stage.spreads.forEach((each, position) => { each.hidden = position !== next; });
  spread.scrollTop = 0;
  if (next !== stage.at) {
    void spread.offsetWidth;
    spread.classList.add("arrive");
    spread.classList.toggle("back", next < stage.at);
  }
  stage.at = next;
  spread.dataset.seen = "yes";
  document.querySelectorAll(".tab").forEach((tab, position) => {
    if (position === next) tab.setAttribute("aria-current", "step");
    else tab.removeAttribute("aria-current");
    const done = stage.spreads[position].dataset.seen && position !== next && !tab.classList.contains("quiz");
    tab.querySelector("b").innerHTML = done ? icon("tick") : tab.classList.contains("quiz") ? "" : position + 1;
  });
  settleGrid(spread);
  tell({ type: "step", step: next + 1, title: spread.dataset.tab, quiz: spread.classList.contains("test") });
}

function build() {
  const parts = [...document.querySelectorAll("body > section")];
  const title = document.querySelector("body > h1");
  const goal = document.querySelector("body > .goal");
  const bar = make("header", "bar", `<nav class="tabs" aria-label="Steps"></nav><button class="theme" type="button"></button>`);
  const main = make("main");
  parts.forEach((part, index) => {
    const quiz = part.classList.contains("test");
    const words = make("div", "words");
    const side = make("div", "side");
    part.dataset.tab = quiz ? "Test" : part.dataset.tab || part.querySelector("h2").textContent;
    if (quiz) {
      const questions = [...part.querySelectorAll(".question")];
      const half = Math.ceil(questions.length / 2);
      words.append(make("h2", "", "Test yourself"), make("p", "", "Everything here comes from the steps you just read."), ...questions.slice(0, half));
      side.append(...questions.slice(half));
      prepareTest(questions, side);
    } else {
      const picture = part.querySelectorAll(":scope > figure, :scope > .example, :scope > table, :scope > pre");
      side.append(...picture);
      words.append(...part.childNodes);
      if (index === 0) words.prepend(title, goal);
      const number = make("div", "number", String(index + 1));
      number.setAttribute("aria-hidden", "true");
      words.prepend(number);
      if (index === 0) number.style.top = "auto";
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
    if (!quiz) words.append(notesFor(index + 1));
    const left = make("div", "turn");
    const right = make("div", "turn");
    if (index > 0) {
      const back = make("button", "quiet-button", `${icon("back")}Back`);
      back.addEventListener("click", () => show(index - 1));
      left.append(back);
    }
    if (embedded && !quiz) {
      const stuck = make("button", "quiet-button stuck", "I don't get this step");
      stuck.addEventListener("click", () => tell({ type: "stuck", step: index + 1, title: part.querySelector("h2, .words h2")?.textContent || part.dataset.tab }));
      left.append(stuck);
    }
    if (index < parts.length - 1) {
      const following = parts[index + 1];
      const name = following.classList.contains("test") ? "Test yourself" : following.dataset.tab || following.querySelector("h2").textContent;
      const next = make("button", "pen-button next", `<span></span>${icon("next")}`);
      next.querySelector("span").textContent = `Next: ${name}`;
      next.addEventListener("click", () => show(index + 1));
      right.append(next);
    }
    words.append(left);
    side.append(right);
    part.classList.add("spread");
    part.replaceChildren(words, side);
    main.append(part);
    const tab = make("button", quiz ? "tab quiz" : "tab", "<b></b><span></span>");
    tab.type = "button";
    tab.querySelector("span").textContent = part.dataset.tab;
    tab.title = part.dataset.tab;
    tab.addEventListener("click", () => show(index));
    bar.querySelector(".tabs").append(tab);
  });
  for (const key of main.querySelectorAll(".key")) {
    const span = document.createElement("span");
    span.append(...key.childNodes);
    key.append(span);
  }
  document.body.prepend(bar, main);
  stage.spreads = parts;
}

function notesFor(step) {
  const notes = document.createElement("textarea");
  notes.className = "notes";
  notes.dataset.step = step;
  notes.placeholder = "Your notes";
  notes.setAttribute("aria-label", `Your notes for step ${step}`);
  notes.maxLength = 4000;
  const key = `notes:${location.pathname}:${step}`;
  if (!embedded) notes.value = remember(key) || "";
  notes.addEventListener("input", () => {
    if (embedded) tell({ type: "note", step, text: notes.value });
    else remember(key, notes.value);
  });
  return notes;
}

function prepareTest(questions, side) {
  const answers = [];
  const finish = () => {
    if (answers.filter(Boolean).length < questions.length) return;
    const right = answers.filter((answer) => answer.right).length;
    const missed = answers.filter((answer) => !answer.right);
    const score = make("div", missed.length ? "score" : "score all-right", `<strong>${right}/${questions.length}</strong><p></p>`);
    score.querySelector("p").textContent = missed.length
      ? `Look again at step ${[...new Set(missed.map((answer) => answer.step))].sort().join(" and step ")}, then try the test once more.`
      : "You got every question right.";
    const after = make("div", "after");
    if (embedded) {
      const talk = make("button", "pen-button", missed.length ? "Go over these with Bob" : "Ask Bob for harder questions");
      talk.addEventListener("click", () => tell({ type: "result", right, total: questions.length, missed }));
      after.append(talk);
    }
    const retry = make("button", "quiet-button retry", "Try the test again");
    retry.addEventListener("click", () => {
      answers.length = 0;
      score.remove();
      after.remove();
      for (const question of questions) {
        question.classList.remove("missed");
        question.querySelector(".why").hidden = true;
        question.querySelector(".again").hidden = true;
        for (const choice of question.querySelectorAll(".choice")) { choice.disabled = false; choice.classList.remove("right", "wrong"); }
      }
      show(stage.at);
    });
    after.append(retry);
    side.querySelector(".turn").before(score, after);
    score.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  questions.forEach((question, position) => {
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
      choice.dataset.letter = "abcdef"[index];
      choice.insertAdjacentHTML("beforeend", '<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="none"/></svg>');
      choice.addEventListener("click", () => {
        const answer = Number(question.dataset.answer);
        const correct = index === answer;
        if (!correct) choice.classList.add("wrong");
        choices[answer].classList.add("right");
        question.classList.toggle("missed", !correct);
        for (const each of choices) each.disabled = true;
        why.hidden = false;
        again.hidden = correct;
        answers[position] = { right: correct, step, question: question.querySelector("p").textContent, picked: choice.textContent.trim(), correct: choices[answer].textContent.trim() };
        finish();
      });
    });
  });
}

function prepareAsking() {
  if (!embedded) return;
  const ask = make("button", "pen-button ask", "Ask Bob about this");
  ask.hidden = true;
  document.body.append(ask);
  const place = () => {
    const selection = getSelection();
    const words = selection.toString().replace(/\s+/g, " ").trim();
    const from = selection.anchorNode?.parentElement;
    if (words.length < 3 || !from?.closest(".spread")) { ask.hidden = true; return; }
    const area = selection.getRangeAt(0).getBoundingClientRect();
    ask.hidden = false;
    ask.style.left = `${Math.max(8, Math.min(innerWidth - ask.offsetWidth - 8, area.left + area.width / 2 - ask.offsetWidth / 2))}px`;
    ask.style.top = `${area.top > 64 + 58 ? area.top - 54 : area.bottom + 10}px`;
    ask.dataset.words = words.slice(0, 600);
  };
  addEventListener("pointerup", () => setTimeout(place));
  addEventListener("keyup", (event) => { if (event.shiftKey || event.key === "Shift") place(); });
  addEventListener("scroll", () => { ask.hidden = true; }, true);
  ask.addEventListener("pointerdown", (event) => event.preventDefault());
  ask.addEventListener("click", () => {
    tell({ type: "ask", words: ask.dataset.words });
    ask.hidden = true;
    getSelection().removeAllRanges();
  });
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
  for (const label of where.querySelectorAll("svg.figure text")) {
    const size = label.getBBox();
    const view = label.ownerSVGElement.viewBox.baseVal;
    if (size.width > Number(label.dataset.room ?? Infinity)) problems.push(`The label "${label.textContent}" is ${Math.ceil(size.width)} wide and does not fit its shape`);
    if (size.x < -4 || size.x + size.width > view.width + 4 || size.y < -4 || size.y + size.height > view.height + 4) problems.push(`The label "${label.textContent}" runs off the picture`);
  }
}

function check() {
  arrange();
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
    if (!spread.classList.contains("test") && spread.scrollHeight > spread.clientHeight * 1.15) problems.push(`${name} is too long for one spread. Shorten it or move part of it into its own step`);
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
