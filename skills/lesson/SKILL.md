---
name: lesson
description: Build a tiny interactive page that teaches one idea by letting the learner predict, then move a slider and watch what changes. Use when the learner asks to see, visualize, play with, or get a page, artifact, demo, or interactive lesson for a concept.
---

# Build a one-idea lesson

A lesson is one screen that gives the learner one "oh, I see it" moment. It uses the parts, colors, and drawing tools from the `notebook` skill, so read `../notebook/SKILL.md` first.

## Decide first

Finish this sentence before writing: "When you move ___, watch ___ do ___." That is the lesson. If you need two sentences, build the first one and offer the second.

Pick the picture that shows the mechanism. A graph suits a relationship between two quantities. A sketch suits structure, steps, or geometry. Use small, real numbers the learner can check in their head.

## Shape

1. **Title and idea.** Name the topic, then state the answer in one plain sentence.
2. **Predict.** Ask one question with two or three choices, one of them the common misconception. The picture stays hidden until they choose.
3. **Play.** One picture and one slider. Add a second slider only if the idea is about how two things interact.
4. **Takeaway.** One full sentence that states what the picture showed. Make it a plain fact, not a slogan.

Keep all visible text under 120 words. Follow the `plain-words` skill, and define a technical term where it first appears. Leave out introductions, history, summaries, and decoration.

## Write the fragment

Save it to `~/Lessons/source/<slug>.html`. Start from this example and change every part to fit the idea.

```html
<h1>Cross-entropy loss</h1>
<p class="idea">Cross-entropy loss measures how much probability the model gave to the right answer. Less probability means a bigger loss.</p>

<section class="predict" data-answer="2">
  <p>The model gives the right answer a probability of 0.9, then 0.1. How much bigger is the loss?</p>
  <button>About 2 times</button>
  <button>About 9 times</button>
  <button>About 22 times</button>
  <p class="why">The loss goes from 0.105 to 2.303, which is about 22 times bigger.</p>
</section>

<section class="play">
  <svg id="fig"></svg>
  <label>Probability of the right answer <input type="range" name="p" min="0.02" max="1" step="0.01" value="0.9"></label>
</section>

<p class="takeaway">The loss gets very large when the model gives the right answer a probability close to zero.</p>
\[ L = -\ln(p) \]

<script>
const fig = plot("#fig", { x: [0, 1], y: [0, 4], xlabel: "probability", ylabel: "loss" });
play(({ p }) => {
  fig.curve((x) => -Math.log(x));
  fig.line(p, 0, p, -Math.log(p));
  fig.dot(p, -Math.log(p), "loss " + (-Math.log(p)).toFixed(2));
});
</script>
```

- `data-answer` is the position of the right button, counting from 0. Work the answer out before writing it.
- For a structure or a process, draw with `sketch` in place of `plot`.

## Build it

Run `node ../notebook/scripts/build.mjs ~/Lessons/source/<slug>.html --lesson` with the script path resolved from this skill's directory. It checks the page by choosing every answer and moving every slider to both ends. If it reports a problem, fix the fragment and run it again.

Then reply with one or two sentences: what to move, and what to watch for. Leave the explanation to the page. When the learner comes back, ask what they noticed and build on it. To change a lesson, edit its source file and rebuild.
