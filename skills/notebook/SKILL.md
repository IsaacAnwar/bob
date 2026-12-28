---
name: notebook
description: The one design system for every teaching page, artifact, cheat sheet, diagram, comparison, or interactive lesson. Gives them the same paper notebook look, parts, colors, fonts, and light and dark toggle. Always use it when making an HTML page that explains something, in place of any other design skill.
---

# Notebook pages

Every teaching page looks like it came from the same paper notebook. You write the content. The build script adds the paper, fonts, colors, and the light and dark button at the top, then tests and opens the page.

For an interactive page about one idea, follow the `lesson` skill for the teaching. It uses these same parts.

## Write the page

Save only the content to `~/Lessons/source/<slug>.html`: an `<h1>`, then the parts below. Leave out `<html>`, `<head>`, and the theme button.

Keep it to one idea per page and 400 words at most. Let a picture do the explaining and keep the words around it short. Pick only the parts the idea needs.

| Part | Write |
|---|---|
| Title, heading | `<h1>`, `<h2>` |
| Opening sentence | `<p class="idea">` |
| Highlighter | `<mark>`, for the few words that matter most |
| Warning or tip | `<p class="sticky">`, one per page |
| Side by side | `<div class="pair"><div>...</div><div>...</div></div>` |
| Numbered steps | `<ol class="steps"><li>` |
| Hidden answer | `<details class="card"><summary>Question</summary><p>Answer</p></details>` |
| Table, code | `<table>` with `<thead>`, `<pre><code>` |
| Guess first | `<section class="predict" data-answer="1">` holding a `<p>`, two or three `<button>`, and `<p class="why">`. Positions count from 0. Everything from the picture on stays hidden until they choose. |
| Slider | `<section class="play">` holding an `<svg id="fig">` and `<label>Name <input type="range" name="k" min="0" max="1" step="0.1" value="0.5"></label>` |
| Last line | `<p class="takeaway">` |
| Math | `\( ... \)` in a sentence, `\[ ... \]` on its own |

## Draw

Put `<svg id="fig"></svg>` where the picture goes and draw it in one `<script>` at the end. Colors are `"ink"`, `"pen"`, `"red"`, `"green"`, and `"marker"`. Use pen for the main thing and red for the thing to watch.

**Graphs.** `const fig = plot("#fig", { x: [0, 1], y: [0, 4], xlabel, ylabel })` gives `curve(fn, color)`, `line(x1, y1, x2, y2, color)`, `dot(x, y, label, color)`, `area(fn, from, to, color)`, and `text(x, y, words, color)`, all in graph units.

**Diagrams.** `const fig = sketch("#fig", { width: 640, height: 320, name: "What it shows" })` gives hand-drawn `box(x, y, w, h, label, color, fill)`, `circle(x, y, r, label, color, fill)`, `line(x1, y1, x2, y2, color)`, `arrow(x1, y1, x2, y2, color)`, and `text(x, y, words, color)`. Letters are about 10 wide, so size boxes to fit their labels. Leave 40 between shapes for arrows.

**Sliders.** `play(({ k }) => { ... })` runs at the start and on every move. It clears the drawings inside the play section first, so draw everything there each time.

## Keep every page the same

These parts, five colors, and three fonts are the whole kit. The build rejects custom styles, other colors, and other libraries. If a page seems to need something else, find the simpler picture that fits the kit.

## Build it

Run `node scripts/build.mjs ~/Lessons/source/<slug>.html` with the script path resolved from this skill's directory. If it reports a problem, fix the content and run it again. To change a page later, edit its source file and rebuild.

Then tell the learner in a sentence or two what to look at. Leave the explanation to the page.
