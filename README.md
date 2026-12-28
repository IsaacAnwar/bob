# Bob

Bob is Pi Learn, a tutoring setup for the Pi terminal agent. Ask for a worked example, check your reasoning, or get one hint at a time. Read typeset LaTeX right in Herdr or a compatible terminal.

![Bob's welcome box, with a blue and red bob wordmark above the words What are we learning today](docs/images/welcome.png)

[Install](#install) · [Try a prompt](#try-a-prompt) · [Use in Herdr](#use-in-herdr)

![Pi Learn in Herdr, comparing cross-entropy loss for true-class probabilities of 0.9 and 0.1 with typeset equations](docs/images/cross-entropy.png)

*A real Pi Learn session in Herdr. TFormula renders the display equations.*

## Install

You'll need Node.js 22.19 or newer with npm. [Download the ZIP](https://github.com/IsaacAnwar/bob/archive/refs/heads/main.zip), extract it, and open a terminal in the extracted folder. If you use Git, you can clone it instead.

```sh
git clone https://github.com/IsaacAnwar/bob.git
cd bob
```

### macOS, Linux, or WSL

```sh
sh ./install.sh
~/.local/bin/bob
```

Keep the extracted folder so the per-user launcher can find it. To run from the checkout, use `npm run setup` once and `npm start` to launch.

### Native Windows

In [Windows Terminal with Git for Windows](https://docs.pi.dev/latest/windows), run these commands in PowerShell.

```powershell
npm.cmd run setup
npm.cmd start
```

In your first session, type `/login` to connect a model:

- **Claude plan:** install [Claude Code](https://claude.com/claude-code), then choose **Sign in with an account** and **Claude**. If you aren't signed in yet, Claude Code opens your browser. Typing `/claude` does the same thing. Bob runs your own Claude Code in the background, so you sign in with Anthropic directly and Bob never sees your login. Usage counts toward your plan. If `ANTHROPIC_API_KEY` is set, Claude Code uses that key instead.
- **Anything else:** pick any other supported provider. An Anthropic API key works here too.

Use `/model` to switch models.

<details>
<summary>Install and dependency details</summary>

Both installers use the same npm lockfile and skip dependency lifecycle scripts. Linux builds the locked `node-pty` dependency separately when needed for TFormula. The build requires Python 3, make, and a C/C++ toolchain, such as `python3` and `build-essential` on Debian or Ubuntu.

Setup uses Pi's usual settings, sessions, and authentication directory, or the directory set with `PI_CODING_AGENT_DIR`. Use an absolute or home-relative path for that override if you launch Pi from different directories. The dark theme, streaming Mermaid, and shortcut defaults are seeded when the corresponding settings files are absent.

</details>

### Install with a coding agent

Open the checkout in Claude Code and run `/setup-pi-learn`. Other coding agents can follow [AGENTS.md](AGENTS.md). To have an agent download and set it up for you, give it this prompt.

> Set up Pi Learn from https://github.com/IsaacAnwar/bob. Follow the repository's AGENTS.md and verify that it starts in a standalone terminal.

## Try a prompt

`bob` loads the [learning skill](skills/learn/SKILL.md) at startup. It guides Pi to answer first, explain the mechanism, and add a worked example or a check for understanding when useful.

**Work through a formula**

> Why does cross-entropy penalize confident wrong predictions? Compare true-class probabilities of 0.9 and 0.1. Show the formula and keep it brief.

**Get one hint**

> Help me differentiate squared error with respect to w. The error is y minus w times x. Give me one chain-rule hint, then let me try.

![Pi Learn identifies the inner and outer functions for squared error, then asks the learner to find their two derivatives](docs/images/chain-rule-hint.png)

**Check your reasoning**

> My classifier has 95% accuracy on a dataset with 95% negatives. Compare it with a classifier that always predicts negative. Show both class recalls and explain what I can conclude.

## Learn in the browser

Ask to learn something, or type `/study`.

> Teach me how overfitting works.

Bob replies with a link and opens the page in your browser, with your terminal chat on the left and the lesson on the right. Both show the same session, so you can type in either one. Each lesson starts from the beginning, explains one idea per step with a picture or a worked example, and ends with a short test on what it taught. Click any paragraph, or select some text, to ask Bob about it on the spot. You can also press **I don't get this step** for another explanation. You can add a note to each step, and notes stay in that browser. The chat folds into a slim bar with **Chat** and **Pages** buttons.

The page runs on your computer at `127.0.0.1` while Bob is open, and only your browser can connect with the private link Bob opens.

The [lesson skill](skills/lesson/SKILL.md) sets how Bob teaches. The [notebook skill](skills/notebook/SKILL.md) gives every page the same layout, type, colors, and light and dark button. The [plain words skill](skills/plain-words/SKILL.md) keeps the writing in clear, full sentences. Finished pages are single files that work offline, saved in `~/Lessons` or the folder set with `PI_LEARN_LESSONS`. If Chrome is installed, Bob tests each page before showing it.

The bundled fonts are Instrument Sans and JetBrains Mono, under the [SIL Open Font License](skills/notebook/assets/fonts/OFL.txt).

## Use in Herdr

Use the full launcher path printed by `sh ./install.sh` as the value in `programs.pi.run` in `~/.config/herdr-app/programs.json`.

```json
{
  "programs": {
    "pi": {
      "run": ["<full launcher path printed by the installer>"]
    }
  }
}
```

Merge this entry into the existing JSON, then start a new Pi session from Herdr's agent menu. Bob fills the terminal and keeps the input box at the bottom. If equation images don't show in your terminal, start it with `bob --tui-mode regular`.

## Terminal math

TFormula renders equation images on macOS and Linux in terminals with compatible Kitty graphics, such as Herdr, Ghostty, Kitty, and WezTerm. Pi's built-in renderer handles native Windows, tmux, and other terminals. Set `PI_LEARN_MATH=0` when launching to use Pi's built-in renderer. Print, JSON, and RPC modes run directly through Pi.

## Customize

- Bob opens with a small welcome box. Start typing and it goes away. Press Ctrl+O for shortcuts, startup notices, the Git branch, cost, and extension status.
- While Bob works, each step is one short line with a moving bar. Click a line to open it, or press Ctrl+O to open them all. Ctrl+T shows the model's thinking.
- The interface is in [`interface`](interface), and its light and dark colors are in [`themes`](themes). Use another theme for one session with `bob --use-theme dark`.
- When Bob is running, it skips `pi-open-tui`, `pi-powerline-footer`, and `neon-header` because they draw over the same parts of the screen. Your Pi settings stay as they are, and plain `pi` still loads them. Bob also hides Pi's update notices.
- Edit [the learning skill](skills/learn/SKILL.md) and start a new session to pick up changes.
- On an existing Pi installation, you can install just the skill with `pi install git:github.com/IsaacAnwar/bob` and invoke it with `/skill:learn`.
- The original header and the `/clear`, `/exit`, and `/session-usage` extensions are in [the optional Herdr package](config/extras). Install it with `~/.local/bin/pi-learn install "$PWD/config/extras"` from this checkout if those commands aren't already installed. The [Open TUI preferences](config/open-tui.json) are for the optional `pi-open-tui` package.
- For the original add-ons, add the package sources from [the Herdr settings example](config/settings.herdr.json) to your Pi settings. Pi installs the configured packages on the next launch.
- In a Git checkout, run `git pull --ff-only` and repeat the setup command to update. For a newer ZIP extracted to a new folder, run the npm setup and start commands from that folder.

[Pi documentation](https://docs.pi.dev/) · [TFormula](https://github.com/mikewang817/TFormula) · [Original Herdr configuration](https://github.com/IsaacAnwar/herdr-config)
