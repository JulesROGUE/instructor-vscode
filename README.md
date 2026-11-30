# Instructor for VS Code

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/JulesROGUE.instructor-vscode?label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=JulesROGUE.instructor-vscode)
[![npm](https://img.shields.io/npm/v/instructor-cli.svg?label=instructor-cli)](https://www.npmjs.com/package/instructor-cli)

Install: search **Instructor** in the Extensions view, or `code --install-extension JulesROGUE.instructor-vscode`.

Run, preview, install and publish [Instructor](https://github.com/JulesROGUE/instructor-cli) AI tasks without leaving VS Code.

An Instructor task is a small form + a prompt, written in Markdown (`INSTRUCTOR.md`).
This extension is a front-end for the **instructor CLI**: every action goes through the CLI,
so tasks behave exactly as they do in the terminal (same agents, same AI answers, same gists).

## Requirements

The [instructor CLI](https://www.npmjs.com/package/instructor-cli) **0.2.0 or later**:

```bash
npm i -g instructor-cli
```

If it is missing or outdated, the extension offers to install it.

## Features

- **Tasks view** (activity bar): project, installed and global tasks, with their form in the tooltip
  (questions answered by AI are marked). Invalid tasks are listed under **Problems**.
- **Run a task**: answer the form with native VS Code pickers and input boxes; the task then starts
  your AI agent (Claude Code, Codex, Gemini CLI…) in an integrated terminal.
  Questions marked `answer: ai` are answered by the agent, not shown.
- **Preview prompt**: answer the form and see the final prompt in an editor, without starting any agent.
- **CodeLens** above each task in Markdown files: `▶ Run`, `Preview prompt`, `Publish`.
- **Diagnostics**: format errors (unknown question type, invalid YAML…) are underlined on the right line;
  unknown template variables and shadowed tasks are warnings.
- **Install** tasks from a gist or a `.md` URL, **publish** tasks to a GitHub gist,
  **generate** a task with AI, **create** one with the wizard, **create `INSTRUCTOR.md`**.
- **Syntax highlighting** of `{{variables}}` and `{{#if}}…{{/if}}` blocks in Markdown, and **snippets**
  (`task`, `q-select`, `q-ai`, `if`…).

## Settings

| Setting | Default | |
|---|---|---|
| `instructor.cliPath` | `instructor` | command or path of the CLI |
| `instructor.formStyle` | `vscode` | `vscode`: native pickers · `terminal`: the CLI asks the questions (supports *Save these answers for next time*) |
| `instructor.codeLens` | `true` | Run / Preview / Publish above each task |

## Development

```bash
npm install
npm test                                   # unit tests
INSTRUCTOR_CLI=instructor npm run test:integration   # runs a downloaded VS Code with the extension
npm run package                            # builds the .vsix
```

Press <kbd>F5</kbd> in VS Code to start an Extension Development Host.
