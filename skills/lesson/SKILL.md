---
name: lesson
description: Teach a topic from the beginning on lesson pages, then test the learner on it. Use whenever the learner asks to learn, study, or understand a topic, or asks for study material, a lesson, an interactive page, or a visual explanation.
---

# Teach first, then test

A lesson assumes the learner knows almost nothing about the topic. It explains one idea at a time, shows each idea with a picture or a worked example, and only then asks questions. Read `../notebook/SKILL.md` for the parts you can use, and read `example.html` in this folder once to see a finished lesson.

If the topic is too big for seven steps, teach the first piece and say what comes next. If the learner has already told you what they know, start from there.

## Plan it

1. **Write the goal.** "After this lesson you can ..." Name something they can do.
2. **Work backwards.** List every idea and every word someone needs before they can do that. Assume they know school arithmetic and everyday life, and nothing from the field.
3. **Put the ideas in order.** Each step may only use words that an earlier step explained. Three to seven steps.
4. **Pick one running example** with small numbers and use it all the way through.

## Write each step

One step is one screen. The left side explains and the right side shows.

- **Heading.** A full, plain statement of the idea, such as "The slope says which way to go".
- **Explanation, 60 to 130 words.** Start from something familiar. Say what the thing is, then why it works. Define each new word in the sentence where it first appears, with `<dfn>`.
- **Key line.** One sentence of 24 words or fewer that states the point of the step.
- **Right side.** At least half of the steps need a figure, and at least one step needs a worked example. A step can have both, which fills the screen well. Use a figure the learner can move, and a worked example that shows every bit of the arithmetic. Give the caption a clear instruction: what to move and what to watch.

The first step answers what the thing is and what problem it solves. Leave out history and applications.

## Write the test

Three to six questions in one section at the end. Never put a question inside a step.

- Ask only about what the steps taught, and link each question to its step with `data-step`.
- Start with an easy question. End with one that uses the idea on new numbers or a new situation.
- Make each wrong choice a mistake a beginner would really make.
- In `why`, explain the reason. The learner reads it after choosing, whether they were right or wrong.
- Work out every answer yourself before you set `data-answer`, and vary its position.

## Show it

Call `make_page` with `kind: "lesson"`. When it opens, reply with one or two sentences that say where to start. End the reply with the link that `make_page` returns. Keep the teaching on the page.

When the learner sends test results, go through each missed question. Find the idea they mixed up, explain it a different way from the page, and ask them one new question about it. If they say they do not get a step, explain it with a new everyday example and check the earlier step it depends on.
