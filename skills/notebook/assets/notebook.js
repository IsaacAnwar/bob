const plots = [];
const problems = [];
const LINE = 32;

function readTheme() {
  try { return localStorage.getItem("notebook-theme"); } catch { return null; }
}
function saveTheme(theme) {
  try { localStorage.setItem("notebook-theme", theme); } catch { return; }
}
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = document.querySelector(".theme");
  if (!button) return;
  const next = theme === "dark" ? "Light" : "Dark";
  const icon = next === "Light"
    ? '<circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v2.6M12 19v2.5M2.6 12h2.5M19 12h2.4M5.3 5.4l1.7 1.8M17 17l1.8 1.7M5.4 18.7L7.1 17M17 7l1.7-1.8"/>'
    : '<path d="M19.6 14.4A8.2 8.2 0 1 1 10.2 4a6.6 6.6 0 0 0 9.4 10.4z"/>';
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${next} mode`;
}
setTheme(readTheme() || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

addEventListener("error", (event) => {
  problems.push(event.message);
  const note = document.createElement("p");
  note.className = "broken";
  note.textContent = "This page hit an error: " + event.message;
  (document.querySelector(".page") || document.body).append(note);
});

function node(name, attributes, words) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (words !== undefined) element.textContent = words;
  return element;
}

function paint(color) {
  if (!["ink", "pen", "red", "green", "marker"].includes(color)) throw new Error(`Unknown notebook color "${color}". Use ink, pen, red, green, or marker.`);
  return `var(--${color})`;
}

function known(...values) {
  if (!values.every(Number.isFinite)) throw new Error("A drawn value is not a finite number");
}

function wobble(...values) {
  const seed = Math.sin(values.reduce((sum, value, index) => sum + value * (index + 1.7), 3)) * 43758.5453;
  return (seed - Math.floor(seed) - 0.5) * 2;
}

function handLine(x1, y1, x2, y2) {
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const bend = wobble(x1, y1, x2, y2) * Math.min(3, length / 50);
  const middleX = (x1 + x2) / 2 - ((y2 - y1) / length) * bend;
  const middleY = (y1 + y2) / 2 + ((x2 - x1) / length) * bend;
  return `M${x1} ${y1}Q${middleX} ${middleY} ${x2} ${y2}`;
}

function prepare(selector, width, height, name) {
  const svg = document.querySelector(selector);
  if (!svg) throw new Error("No element matches " + selector);
  svg.classList.add("figure");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("role", "img");
  if (!svg.hasAttribute("aria-label")) svg.setAttribute("aria-label", name);
  return svg;
}

function writing(x, y, words, color, anchor) {
  return node("text", { x, y, "text-anchor": anchor, "font-size": 18, style: `fill: ${paint(color)}; paint-order: stroke; stroke: var(--paper); stroke-width: 6px; stroke-linejoin: round` }, words);
}

function ticks([low, high]) {
  const raw = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((size) => size * power).find((size) => size >= raw * 0.99);
  const values = [];
  for (let index = Math.ceil(low / step - 1e-9); index * step <= high + step * 1e-9; index++) values.push(Number((index * step).toPrecision(6)));
  return { step, values };
}

function plot(selector, { x, y, xlabel = "", ylabel = "" }) {
  const svg = prepare(selector, 640, 352, `${ylabel} against ${xlabel}`);
  const box = { left: 48, right: 624, top: 36, bottom: 296 };
  const px = (value) => box.left + ((value - x[0]) / (x[1] - x[0])) * (box.right - box.left);
  const py = (value) => box.bottom - ((value - y[0]) / (y[1] - y[0])) * (box.bottom - box.top);
  const clip = "clip-" + plots.length;
  const defs = node("defs", {});
  const area = node("clipPath", { id: clip });
  area.append(node("rect", { x: box.left, y: box.top - 6, width: box.right - box.left, height: box.bottom - box.top + 6 }));
  defs.append(area);
  const frame = node("g", {});
  const shapes = node("g", { "clip-path": `url(#${clip})` });
  const marks = node("g", {});
  const across = ticks(x);
  const upward = ticks(y);
  const gridLines = ({ step, values }, [low, high]) => {
    const fine = step / 4;
    const lines = [];
    for (let index = Math.ceil(low / fine - 1e-9); index * fine <= high + fine * 1e-9; index++) lines.push(index * fine);
    return lines.length ? lines : values;
  };
  for (const value of gridLines(across, x)) frame.append(node("line", { x1: px(value), x2: px(value), y1: box.top, y2: box.bottom, stroke: "var(--grid)" }));
  for (const value of gridLines(upward, y)) frame.append(node("line", { x1: box.left, x2: box.right, y1: py(value), y2: py(value), stroke: "var(--grid)" }));
  frame.append(node("path", { d: handLine(box.left, box.top - 8, box.left, box.bottom), fill: "none", stroke: "var(--ink)", "stroke-width": 2, "stroke-linecap": "round" }));
  const floor = y[0] < 0 && y[1] > 0 ? py(0) : box.bottom;
  frame.append(node("path", { d: handLine(box.left, floor, box.right + 6, floor), fill: "none", stroke: "var(--ink)", "stroke-width": 2, "stroke-linecap": "round" }));
  for (const value of upward.values) frame.append(node("text", { x: box.left - 9, y: py(value) + 6, "text-anchor": "end" }, value));
  for (const value of across.values) frame.append(node("text", { x: px(value), y: box.bottom + 23, "text-anchor": "middle" }, value));
  frame.append(node("text", { x: box.left, y: 18, "font-size": 17 }, ylabel));
  frame.append(node("text", { x: box.right, y: box.bottom + 47, "text-anchor": "end", "font-size": 17 }, xlabel));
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
    curve(fn, color = "pen") { shapes.append(node("path", { d: trace(fn, x[0], x[1]), fill: "none", stroke: paint(color), "stroke-width": 3.5, "stroke-linejoin": "round", "stroke-linecap": "round" })); },
    area(fn, from, to, color = "marker") {
      known(from, to);
      const top = trace(fn, from, to);
      if (top) shapes.append(node("path", { d: `${top}L${px(to)} ${py(0)}L${px(from)} ${py(0)}Z`, fill: paint(color), opacity: 0.55 }));
    },
    line(x1, y1, x2, y2, color = "red") {
      known(x1, y1, x2, y2);
      shapes.append(node("line", { x1: px(x1), y1: py(y1), x2: px(x2), y2: py(y2), stroke: paint(color), "stroke-width": 3, "stroke-linecap": "round" }));
    },
    dot(atX, atY, label, color = "red") {
      known(atX, atY);
      marks.append(node("circle", { cx: px(atX), cy: Math.max(box.top, Math.min(box.bottom, py(atY))), r: 7.5, fill: paint(color) }));
      if (label !== undefined) api.text(atX, atY, label, color);
    },
    text(atX, atY, words, color = "ink") {
      known(atX, atY);
      const flip = px(atX) > 430;
      const spotY = Math.max(box.top + 8, Math.min(box.bottom - 12, py(atY) - 24));
      marks.append(writing(px(atX) + (flip ? -8 : 12), spotY, words, color, flip ? "end" : "start"));
    },
  };
  api.live = Boolean(svg.closest(".play"));
  plots.push(api);
  return api;
}

function sketch(selector, { width = 640, height = 320, name = "Sketch" } = {}) {
  if (width !== 640) throw new Error("Every sketch is 640 wide, so the lettering stays the same size. Change the height instead");
  const svg = prepare(selector, width, height, name);
  const layer = node("g", {});
  svg.append(layer);
  const inside = (x, y) => {
    known(x, y);
    if (x < 0 || y < 0 || x > width || y > height) throw new Error(`Point ${x}, ${y} is outside the ${width} by ${height} sketch`);
  };
  const stroke = (d, color, fill = "none") => layer.append(node("path", { d, fill, stroke: paint(color), "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  const api = {
    clear() { layer.replaceChildren(); },
    box(x, y, w, h, label, color = "pen", fill) {
      inside(x, y); inside(x + w, y + h);
      if (fill) layer.append(node("rect", { x, y, width: w, height: h, rx: 5, fill: paint(fill) }));
      stroke(handLine(x - 2, y, x + w + 2, y) + handLine(x + w, y - 2, x + w, y + h + 2) + handLine(x + w + 2, y + h, x - 2, y + h) + handLine(x, y + h + 2, x, y - 2), color);
      if (label !== undefined) layer.append(node("text", { x: x + w / 2, y: y + h / 2 + 6, "data-room": w - 8, "text-anchor": "middle", "font-size": 18 }, label));
    },
    circle(x, y, r, label, color = "pen", fill) {
      inside(x - r, y - r); inside(x + r, y + r);
      const shift = wobble(x, y, r) * r * 0.05;
      stroke(`M${x + shift} ${y - r}C${x + r * 0.62} ${y - r} ${x + r} ${y - r * 0.5} ${x + r} ${y + shift}S${x + r * 0.5} ${y + r} ${x - shift} ${y + r}S${x - r} ${y + r * 0.55} ${x - r} ${y}S${x - r * 0.5} ${y - r * 1.02} ${x + r * 0.14} ${y - r * 0.98}`, color, fill ? paint(fill) : "none");
      if (label !== undefined) layer.append(node("text", { x, y: y + 6, "data-room": r * 2 - 8, "text-anchor": "middle", "font-size": 18 }, label));
    },
    line(x1, y1, x2, y2, color = "ink") { inside(x1, y1); inside(x2, y2); stroke(handLine(x1, y1, x2, y2), color); },
    arrow(x1, y1, x2, y2, color = "ink") {
      inside(x1, y1); inside(x2, y2);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = (turn) => `M${x2} ${y2}L${x2 - 13 * Math.cos(angle + turn)} ${y2 - 13 * Math.sin(angle + turn)}`;
      stroke(handLine(x1, y1, x2, y2) + head(0.5) + head(-0.45), color);
    },
    text(x, y, words, color = "ink", anchor = "middle") { inside(x, y); layer.append(writing(x, y, words, color, anchor)); },
  };
  api.live = Boolean(svg.closest(".play"));
  plots.push(api);
  return api;
}

function play(draw) {
  const inputs = [...document.querySelectorAll(".play input")];
  const update = () => {
    for (const each of plots) if (each.live) each.clear();
    const values = {};
    for (const input of inputs) {
      values[input.name] = input.type === "checkbox" ? input.checked : Number(input.value);
      const shown = input.parentElement.querySelector("output");
      if (shown) shown.textContent = input.value + (input.dataset.unit || "");
    }
    draw(values);
  };
  for (const input of inputs) {
    if (input.type === "range") input.before(document.createElement("output"));
    input.addEventListener("input", update);
  }
  update();
}

function snap() {
  for (const element of document.querySelectorAll("svg.figure, math[display=block], table, pre, .sticky, .pair")) {
    if (!element.offsetParent && !element.getClientRects().length) continue;
    element.style.marginBottom = "0px";
    const height = element.getBoundingClientRect().height;
    const tall = element.classList.contains("sticky") ? element.offsetHeight : height;
    element.style.marginBottom = `${(Math.ceil(tall / LINE - 0.02) * LINE - tall).toFixed(2)}px`;
  }
}

addEventListener("DOMContentLoaded", () => {
  setTheme(document.documentElement.dataset.theme);
  document.querySelector(".theme").addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    saveTheme(theme);
    setTheme(theme);
  });
  addEventListener("storage", (event) => {
    if (event.key === "notebook-theme" && event.newValue) setTheme(event.newValue);
  });
  for (const element of document.querySelectorAll(".takeaway")) {
    const span = document.createElement("span");
    span.append(...element.childNodes);
    element.append(span);
  }
  const predict = document.querySelector(".predict");
  if (predict) {
    const buttons = [...predict.querySelectorAll("button")];
    const later = [...document.querySelectorAll(".play, .takeaway, .takeaway ~ :not(script, .broken), .why")];
    for (const element of later) element.hidden = true;
    buttons.forEach((button, index) => {
      button.dataset.letter = "abcdef"[index];
      button.insertAdjacentHTML("beforeend", '<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><path d="M27 5C15 1 4 9 4 20c0 10 8 17 18 16 10-1 15-9 14-18C35 9 27 3 16 5"/></svg>');
      button.addEventListener("click", () => {
        const answer = Number(predict.dataset.answer);
        if (index !== answer) button.classList.add("wrong");
        buttons[answer].classList.add("right");
        for (const each of buttons) each.disabled = true;
        for (const element of later) element.hidden = false;
        snap();
      });
    });
  }
  snap();
  addEventListener("resize", snap);
  document.fonts.ready.then(snap);
  if (location.hash.startsWith("#check")) {
    Promise.all([...document.fonts].map((font) => font.load())).then(() => check(Number(location.hash.slice(6)) || 0));
  }
});

function checkLabels() {
  for (const label of document.querySelectorAll("svg.figure text")) {
    const size = label.getBBox();
    const view = label.ownerSVGElement.viewBox.baseVal;
    if (size.width > Number(label.dataset.room ?? Infinity)) problems.push(`The label "${label.textContent}" is ${Math.ceil(size.width)} wide and does not fit its shape`);
    if (size.x < -2 || size.x + size.width > view.width + 2) problems.push(`The label "${label.textContent}" runs off the picture`);
  }
}

function check(choice) {
  document.querySelectorAll(".predict button")[choice]?.click();
  for (const card of document.querySelectorAll("details")) card.open = true;
  for (const input of document.querySelectorAll('.play input[type="range"]')) {
    const start = input.value;
    for (const value of [input.min || 0, input.max || 100, start]) {
      input.value = value;
      input.dispatchEvent(new Event("input"));
      checkLabels();
    }
  }
  for (const button of document.querySelectorAll(".play button")) {
    button.click();
    checkLabels();
  }
  checkLabels();
  const before = document.documentElement.dataset.theme;
  const toggle = document.querySelector(".theme");
  toggle.click();
  if (document.documentElement.dataset.theme === before) problems.push("The light and dark button does nothing");
  toggle.click();
  if (document.documentElement.scrollWidth > innerWidth + 1) problems.push("The page is wider than the screen");
  document.documentElement.dataset.check = problems.length ? "problem: " + problems[0] : "ok";
}
