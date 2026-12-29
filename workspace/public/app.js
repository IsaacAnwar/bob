const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const talk = $("talk");
const words = $("words");
const send = $("send");
const page = $("page");
const blank = $("blank");
const store = {
  get: (key) => localStorage.getItem(`bob-${key}`),
  set: (key, value) => localStorage.setItem(`bob-${key}`, value),
};
const narrow = matchMedia("(max-width: 820px)");
const app = { page: null, steps: [], step: 1, title: "", quiz: false, busy: false, live: true, pages: [], quote: "", draft: null };

function setTheme(theme) {
  root.dataset.theme = theme;
  const dark = theme === "dark";
  const icon = dark
    ? '<circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v2.6M12 19v2.5M2.6 12h2.5M19 12h2.4M5.3 5.4l1.7 1.8M17 17l1.8 1.7M5.4 18.7L7.1 17M17 7l1.7-1.8"/>'
    : '<path d="M19.6 14.4A8.2 8.2 0 1 1 10.2 4a6.6 6.6 0 0 0 9.4 10.4z"/>';
  $("theme").innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${dark ? "Light" : "Dark"} mode`;
}
$("theme").addEventListener("click", () => {
  const theme = root.dataset.theme === "dark" ? "light" : "dark";
  store.set("theme", theme);
  setTheme(theme);
});
setTheme(store.get("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

function stuckToEnd() {
  return talk.scrollHeight - talk.scrollTop - talk.clientHeight < 80;
}
function toEnd() {
  talk.scrollTop = talk.scrollHeight;
}
function lessonIn(link) {
  try {
    const address = new URL(link.href);
    const slug = ["127.0.0.1", "localhost"].includes(address.hostname) && address.searchParams.get("page");
    return app.pages.find((each) => each.slug === slug);
  } catch {
    return undefined;
  }
}
function dressLinks(where) {
  for (const link of where.querySelectorAll("a:not(.open-lesson)")) {
    const lesson = lessonIn(link);
    if (!lesson) continue;
    link.className = "open-lesson";
    link.innerHTML = '<i class="sheet" aria-hidden="true"></i><span><b></b><small>Open the lesson</small></span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    link.querySelector("b").textContent = lesson.title;
    link.title = link.href;
  }
}
function showLesson() {
  const card = $("lesson");
  const writing = Boolean(app.draft);
  card.hidden = !writing && !app.page;
  card.classList.toggle("writing-now", writing);
  if (card.hidden) return;
  const track = card.querySelector(".track");
  card.querySelector("h2").textContent = writing ? app.draft.title || "New lesson" : app.pages.find((each) => each.slug === app.page)?.title ?? "Lesson";
  const count = app.steps.filter((each) => each.name !== "Test").length;
  card.querySelector("p").textContent = writing
    ? app.draft.steps.length ? `Writing part ${app.draft.steps.length}` : "Planning the steps"
    : app.quiz ? "Test" : count ? `Step ${app.step} of ${count}: ${app.title}` : "Open now";
  track.replaceChildren(...(writing ? [] : app.steps).map((each, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.title = each.name;
    button.setAttribute("aria-label", `Go to ${each.name}`);
    button.classList.toggle("seen", Boolean(each.seen));
    if (index + 1 === app.step) button.setAttribute("aria-current", "step");
    button.addEventListener("click", () => {
      page.contentWindow.postMessage({ bob: true, step: index + 1 }, "*");
      if (narrow.matches) fold(true);
    });
    return button;
  }));
}
function put({ id, role, html }) {
  const follow = stuckToEnd() || role === "you";
  let entry = talk.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!entry) {
    entry = document.createElement("div");
    entry.dataset.id = id;
    entry.className = `said ${role === "you" ? "you" : "bob-says"}`;
    talk.append(entry);
  }
  entry.innerHTML = html;
  dressLinks(entry);
  if (follow) toEnd();
}

function refresh() {
  $("theme").hidden = blank.hidden;
  document.body.classList.toggle("busy", app.busy);
  $("mood").textContent = !app.live ? "Closed" : app.busy ? "Working" : "Ready";
  showLesson();
  document.body.classList.toggle("closed", !app.live);
  const icons = {
    send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    stop: '<path d="M7.500 7.500h9v9h-9z" fill="currentColor"/>',
  };
  const stopping = app.busy && !words.value.trim();
  send.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[stopping ? "stop" : "send"]}</svg>`;
  send.setAttribute("aria-label", stopping ? "Stop Bob" : "Send");
  send.disabled = !app.live || (!stopping && !words.value.trim() && !app.quote);
  words.disabled = !app.live;
  $("prompts").hidden = !app.live || app.busy || !app.page || app.quiz || Boolean(app.quote);
  words.placeholder = app.quote ? "What do you want to know about it?" : app.draft ? "Ask Bob anything" : app.page ? app.quiz ? "Ask about the test" : `Ask about step ${app.step}` : "What do you want to learn?";
  words.style.height = "auto";
  words.style.height = `${words.scrollHeight}px`;
}

function setStatus({ busy, status, waiting }) {
  const follow = stuckToEnd();
  app.busy = busy;
  $("status").hidden = !busy;
  $("status").classList.toggle("still", Boolean(waiting));
  $("status-words").textContent = status;
  refresh();
  if (follow) toEnd();
}
function setClosed() {
  app.live = false;
  app.busy = false;
  $("status").hidden = false;
  $("status").classList.add("still");
  $("status-words").textContent = "Bob is closed. Run bob -c in your terminal and this page will reconnect.";
  refresh();
}

function pageButton({ slug, title }) {
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = '<i class="sheet" aria-hidden="true"></i><span></span>';
  button.lastChild.textContent = title;
  if (slug === app.page) button.setAttribute("aria-current", "page");
  button.addEventListener("click", () => { openPage(slug); $("shelf").hidePopover(); });
  const item = document.createElement("li");
  item.append(button);
  return item;
}
function fillShelf() {
  const list = $("shelf").querySelector("ul");
  list.replaceChildren(...app.pages.map(pageButton));
  $("shelf").querySelector("p")?.remove();
  if (!app.pages.length) list.insertAdjacentHTML("beforebegin", "<p>Your lessons will be listed here.</p>");
}

function openPage(slug, version = Date.now()) {
  app.page = slug;
  app.step = 1;
  app.steps = [];
  app.title = "";
  app.quiz = false;
  app.draft = null;
  page.src = `/pages/${slug}.html?v=${version}#theme=${root.dataset.theme}`;
  page.hidden = false;
  blank.hidden = true;
  const address = new URL(location.href);
  address.searchParams.set("page", slug);
  history.replaceState(null, "", address);
  document.title = `${app.pages.find((each) => each.slug === slug)?.title ?? "Notebook"} · Bob`;
  fillShelf();
  refresh();
}
function showDraft(draft) {
  const starting = !app.draft;
  app.draft = draft;
  if (!draft) {
    if (app.page) { page.hidden = false; blank.hidden = true; refresh(); }
    else showWelcome();
    return;
  }
  page.hidden = true;
  blank.hidden = false;
  if (starting || !blank.querySelector(".plan")) blank.innerHTML = '<div class="inside writing"><h1></h1><p>Bob is writing this lesson. It opens here when it is ready.</p><ol class="plan"></ol></div>';
  blank.querySelector("h1").textContent = draft.title || "New lesson";
  const plan = blank.querySelector(".plan");
  draft.steps.forEach((step, index) => {
    let item = plan.children[index];
    if (!item) {
      item = document.createElement("li");
      item.innerHTML = "<b></b><span></span>";
      item.querySelector("b").textContent = index + 1;
      plan.append(item);
    }
    item.querySelector("span").textContent = step;
  });
  while (plan.children.length > draft.steps.length) plan.lastChild.remove();
  refresh();
}
const STARTERS = [
  ["How vaccines work", "M12 3.500l7 2.600v5.400c0 4.300-2.900 7.400-7 9-4.100-1.600-7-4.700-7-9V6.100zM12 8.500v7M8.500 12h7"],
  ["What inflation is", "M4 19.500h16M6.500 16v-3M11 16v-5.500M15.500 16V8M5.500 8.500L12 4.500l3 1.500 4.500-2.500"],
  ["How a neural network learns", "M7.500 7.200l3 3.600M7.500 16.800l3-3.600M14 12h3M7.700 6A1.900 1.900 0 1 1 3.900 6a1.900 1.900 0 0 1 3.800 0zM7.700 18a1.900 1.900 0 1 1-3.800 0 1.900 1.900 0 0 1 3.800 0zM14 12a1.900 1.900 0 1 1-3.800 0 1.900 1.900 0 0 1 3.800 0zM20.800 12a1.900 1.900 0 1 1-3.800 0 1.900 1.900 0 0 1 3.800 0z"],
];
function showWelcome() {
  page.hidden = true;
  blank.hidden = false;
  blank.innerHTML = '<div class="inside"><div class="left"><h1>What do you want to learn?</h1><p>Name any topic in the chat, even one you know nothing about. Bob starts from the beginning, explains one step at a time, and ends with a short test.</p><h2>Topics to try</h2><ul class="rows starters"></ul></div><div class="right"><h2>Your pages</h2></div></div>';
  const face = document.querySelector(".mark").cloneNode(true);
  face.classList.remove("mark");
  blank.querySelector(".left").prepend(face);
  for (const [topic, drawing] of STARTERS) {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${drawing}"/></svg><span></span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
    button.querySelector("span").textContent = topic;
    button.disabled = !app.live;
    button.addEventListener("click", () => say(`Teach me ${topic[0].toLowerCase()}${topic.slice(1)}`));
    const item = document.createElement("li");
    item.append(button);
    blank.querySelector(".starters").append(item);
  }
  const right = blank.querySelector(".right");
  if (app.pages.length) {
    const list = document.createElement("ul");
    list.className = "rows";
    for (const each of app.pages.slice(0, 12)) {
      const item = pageButton(each);
      const day = document.createElement("time");
      day.textContent = new Date(each.changed).toLocaleDateString(undefined, { day: "numeric", month: "short" });
      item.firstChild.append(day);
      list.append(item);
    }
    right.append(list);
  } else right.insertAdjacentHTML("beforeend", "<p>Finished lessons are kept here, so you can read them again.</p>");
  refresh();
}

async function post(path, body) {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (response.status === 503) setClosed();
  return response.ok;
}
async function say(text) {
  const sent = await post("/send", { text, view: app.page ? { page: app.page, step: app.step, title: app.title } : null }).catch(() => false);
  if (!sent && app.live) {
    $("status").hidden = false;
    $("status").classList.add("still");
    $("status-words").textContent = "That message did not reach Bob. Try sending it again.";
  }
  return sent;
}
const quoted = (text, question) => `> ${text.replace(/\s*\n\s*/g, " ")}\n\n${question}`;
function setQuote(text) {
  app.quote = text;
  $("quote").hidden = !text;
  $("quote").querySelector("span").textContent = text;
  refresh();
}

$("composer").addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = words.value.trim();
  if (app.busy && !text) { post("/stop", {}); return; }
  if (!text && !app.quote) return;
  const quote = app.quote;
  const full = quote ? quoted(quote, text || "Explain this more simply") : text;
  words.value = "";
  setQuote("");
  if (!(await say(full))) { words.value = text; setQuote(quote); }
});
words.addEventListener("input", refresh);
words.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (words.value.trim() || app.quote) $("composer").requestSubmit();
  }
});
$("quote").querySelector("button").addEventListener("click", () => { setQuote(""); words.focus(); });
for (const button of $("prompts").children) button.addEventListener("click", () => say(button.dataset.text));
$("shelf").addEventListener("toggle", (event) => $("shelf-button").setAttribute("aria-expanded", String(event.newState === "open")));

function fold(folded, focus = true) {
  document.body.classList.toggle("folded", folded);
  if (!folded) document.body.classList.remove("unread");
  $("to-chat").toggleAttribute("aria-current", !folded);
  $("to-page").toggleAttribute("aria-current", folded);
  if (!narrow.matches) store.set("folded", folded ? "yes" : "");
  if (!focus) return;
  if (!folded) { words.focus(); toEnd(); refresh(); }
  else if (!narrow.matches) $("unfold").focus();
}
$("fold").addEventListener("click", () => fold(true));
$("to-page").addEventListener("click", () => fold(true));
for (const id of ["unfold", "to-chat"]) $(id).addEventListener("click", () => fold(false));

function setWidth(width) {
  const size = Math.round(Math.max(300, Math.min(innerWidth * 0.45, 600, width)));
  document.body.style.setProperty("--chat", `${size}px`);
  store.set("chat", size);
}
if (store.get("chat")) setWidth(Number(store.get("chat")));
$("divider").addEventListener("pointerdown", (event) => {
  $("divider").setPointerCapture(event.pointerId);
  document.body.classList.add("dragging");
});
$("divider").addEventListener("pointermove", (event) => { if (document.body.classList.contains("dragging")) setWidth(event.clientX); });
$("divider").addEventListener("lostpointercapture", () => document.body.classList.remove("dragging"));
$("divider").addEventListener("keydown", (event) => {
  const change = { ArrowLeft: -24, ArrowRight: 24 }[event.key];
  if (change) setWidth(parseInt(getComputedStyle(document.body).getPropertyValue("--chat"), 10) + change);
});

let flight = null;
const announceFlight = () => { if (flight) page.contentWindow?.postMessage({ bob: true, flight: true }, "*"); };
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  import("/flight.js").then(({ createFlight }) => { flight = createFlight(); announceFlight(); }).catch(() => { flight = null; });
}
function onScreen(place) {
  const frame = page.getBoundingClientRect();
  return { ...place, x: frame.left + Number(place?.x), y: frame.top + Number(place?.y) };
}
function landing() {
  const box = talk.getBoundingClientRect();
  const message = [...talk.querySelectorAll(".said.you")].at(-1)?.getBoundingClientRect();
  const x = message ? message.left + Math.min(34, message.width / 2) : box.left + box.width / 2;
  const y = message ? message.top + message.height / 2 : box.bottom - 20;
  return { x, y: Math.max(box.top + 20, Math.min(box.bottom - 16, y)) };
}
function sendPlane(from) {
  flight?.fly(onScreen(from), landing, () => {
    const message = [...talk.querySelectorAll(".said.you")].at(-1);
    message?.classList.add("landed");
    message?.addEventListener("animationend", () => message.classList.remove("landed"), { once: true });
  });
}

addEventListener("message", (event) => {
  if (event.source !== page.contentWindow || !event.data?.bob) return;
  const data = event.data;
  if (data.type === "theme" && ["light", "dark"].includes(data.theme)) {
    store.set("theme", data.theme);
    setTheme(data.theme);
  }
  if (data.type === "ready") {
    const notes = {};
    for (let step = 1; step <= 9; step++) {
      const text = store.get(`note-${app.page}-${step}`);
      if (text) notes[step] = text;
    }
    page.contentWindow.postMessage({ bob: true, notes }, "*");
    announceFlight();
  }
  if (data.type === "cue" && ["hover", "open", "type", "gone"].includes(data.name)) {
    flight?.cue(data.name, data.name === "type" ? { length: Number(data.length) || 0 } : onScreen(data));
    return;
  }
  if (data.type === "note" && Number.isInteger(data.step)) store.set(`note-${app.page}-${data.step}`, String(data.text).slice(0, 4000));
  if (data.type === "step") Object.assign(app, { step: Number(data.step) || 1, title: String(data.title).slice(0, 120), quiz: Boolean(data.quiz), steps: Array.isArray(data.steps) ? data.steps.slice(0, 9).map((each) => ({ name: String(each.name).slice(0, 40), seen: Boolean(each.seen) })) : [] });
  if (data.type === "ask") {
    const about = String(data.words).slice(0, 600);
    const question = String(data.question ?? "").trim().slice(0, 600);
    fold(false, !question);
    if (question) { say(quoted(about, question)); sendPlane(data.from); }
    else { setQuote(about); words.focus(); }
  }
  if (data.type === "stuck") {
    fold(false);
    say(`I don't get step ${Number(data.step) || 1}, "${String(data.title).slice(0, 120)}". Explain it another way.`);
    sendPlane(data.from);
  }
  if (data.type === "result") {
    fold(false);
    const missed = Array.isArray(data.missed) ? data.missed.slice(0, 6) : [];
    say(missed.length
      ? `I got ${Number(data.right)} of ${Number(data.total)} on the test. Go over what I missed:\n${missed.map((each) => `- ${String(each.question).slice(0, 240)} I picked "${String(each.picked).slice(0, 160)}".`).join("\n")}`
      : `I got all ${Number(data.total)} right. Ask me something harder about this.`);
    sendPlane(data.from);
  }
  refresh();
});

const events = new EventSource("/events");
const on = (type, handler) => events.addEventListener(type, (event) => handler(JSON.parse(event.data)));
on("hello", (state) => {
  app.live = state.live;
  app.pages = state.pages;
  talk.replaceChildren();
  state.messages.forEach(put);
  toEnd();
  fillShelf();
  setStatus(state);
  if (!state.live) setClosed();
  const wanted = new URLSearchParams(location.search).get("page") || state.page;
  if (state.draft) showDraft(state.draft);
  else if (app.page) refresh();
  else if (wanted && app.pages.some(({ slug }) => slug === wanted)) openPage(wanted);
  else showWelcome();
});
on("message", (entry) => {
  put(entry);
  if (entry.role === "bob" && document.body.classList.contains("folded")) document.body.classList.add("unread");
});
talk.addEventListener("click", (event) => {
  const lesson = event.target.closest("a") && lessonIn(event.target.closest("a"));
  if (!lesson) return;
  event.preventDefault();
  if (lesson.slug !== app.page) openPage(lesson.slug);
  if (narrow.matches) fold(true);
});
on("drop", ({ id }) => talk.querySelector(`[data-id="${CSS.escape(id)}"]`)?.remove());
on("status", setStatus);
on("draft", showDraft);
on("page", ({ slug, pages }) => {
  app.pages = pages;
  openPage(slug);
  dressLinks(talk);
  if (narrow.matches) fold(true);
});
on("closed", setClosed);
events.addEventListener("error", setClosed);
fold(!narrow.matches && Boolean(store.get("folded")), false);
refresh();
