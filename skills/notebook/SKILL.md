---
name: notebook
description: The one design system for every teaching page Bob makes, including lessons, cheat sheets, diagrams, and comparisons. Lists the page parts and drawing tools. Read it before calling make_page, in place of any other design skill.
---

# Notebook pages

Every page opens beside the chat with the same clean layout. The left side explains in words. The right side is a wide area for pictures and worked examples, and it fills the height of the screen. You write the content, and `make_page` adds the design, tests the page, and opens it.

## Structure

```html
<h1>Short topic name</h1>
<p class="goal">After this page you can ...</p>

<section class="step" data-tab="Short tab name">
  <h2>What this step says</h2>
  <p>...</p>
  <p class="key">The point in one sentence.</p>
  <figure>
    <svg id="fig1"></svg>
    <label>Name <input type="range" name="k" min="0" max="1" step="0.1" value="0.5"></label>
    <figcaption>What to move and what to watch.</figcaption>
  </figure>
</section>

<section class="test">
  <div class="question" data-answer="1" data-step="1">
    <p>Question?</p>
    <button>Choice</button><button>Choice</button><button>Choice</button>
    <p class="why">The reason.</p>
  </div>
</section>

<script>
const fig1 = plot("#fig1", { x: [0, 1], y: [0, 4], xlabel: "size", ylabel: "cost" });
play("#fig1", ({ k }) => { fig1.curve((x) => k * x); fig1.dot(1, k, "cost " + k); });
</script>
```

Each step is one screen with its own tab, and the tab name has 20 letters at most. Figures, examples, tables, and code go to the right side by themselves. Everything else goes on the left. Next and Back buttons, step numbers, the score, and the light and dark button are added for you. `data-answer` counts from 0 and `data-step` counts from 1.

A lesson (`kind: "lesson"`) has 3 to 7 steps and ends with a test. A cheat sheet (`kind: "sheet"`) has 1 to 5 steps and no test unless they ask for one. Write every line by the `plain-words` skill.

## Parts

| Part | Write |
|---|---|
| New word, where you explain it | `<dfn>loss</dfn>` |
| Words to remember | `<dl class="terms"><dt>Loss</dt><dd>How far off the guesses are.</dd></dl>` |
| Point of the step | `<p class="key">`, once per step |
| Mark a few words | `<mark>` |
| Worked example | `<div class="example"><h3>...</h3><p>...</p></div>`, with no other `<div>` inside |
| Numbered steps | `<ol class="steps"><li>` |
| Table, code | `<table>` with `<thead>`, `<pre><code>` |
| Link to a source | `<a href="https://...">`, which opens in a new tab |
| Math | `\( ... \)` in a sentence, `\[ ... \]` on its own |
| Slider, tick box, button | Inside the `<figure>`: `<label>Name <input type="range" ...></label>`, `<label><input type="checkbox" name="on"> Name</label>`, `<button type="button" id="again">` |

## Drawing

Use one `<figure>` per step, and give each `<svg>` its own id. Colors are `"ink"`, `"pen"`, `"red"`, `"green"`, and `"marker"`. Pen is for the main thing and red is for the thing to watch.

**Graphs.** `plot("#id", { x: [from, to], y: [from, to], xlabel, ylabel })` gives `curve(fn, color)`, `line(x1, y1, x2, y2, color)`, `dot(x, y, label, color)`, `area(fn, from, to, color)`, and `text(x, y, words, color)`, all in graph units.

**Diagrams.** `sketch("#id", { height: 280, name: "What it shows" })` is always 480 wide and gives `box(x, y, w, h, label, color, fill)`, `circle(x, y, r, label, color, fill)`, `line(x1, y1, x2, y2, color)`, `arrow(x1, y1, x2, y2, color)`, and `text(x, y, words, color)`. These are the full signatures. `label`, `color`, and `fill` are optional, and `fill` is one of the five colors. A letter is about 10 wide, so a box needs 10 for each letter plus 16. Leave 40 between shapes for arrows, and end an arrow at least 12 away from any words. A fill is drawn as a light tint, so labels stay readable. A height from 280 to 360 fills the space well.

**Show amounts by size.** When a picture is about numbers, make the length or height of a box follow the value, or use a graph. Boxes that only repeat words from the left side do not help.

**Moving pictures.** `play("#id", ({ k }) => { ... })` draws at the start and after every change, and clears that picture first. Draw everything inside it. It returns a function that draws again, for a button's click listener. A picture that never changes needs no `play`.

Your script runs in its own scope, so any variable name is safe.

These parts, five colors, and two fonts are the whole kit. `make_page` rejects custom styles, other colors, and other libraries. If something does not fit, find a simpler picture.

## Fixing and changing

`make_page` tests every slider, button, and answer. If it reports problems, send only `edits` with the exact text to replace. Use `edits` too when the learner asks for a change to a page. The content of each page is saved in `~/Lessons/source/<slug>.html`.
