'use strict';
const vscode = require('vscode');

/**
 * Native VS Code form for a task: one input box / quick pick per question answered by the user.
 * Questions with `answer: ai` or `answer: default` are left to the CLI.
 * Returns the answers, or undefined if the user cancelled (Escape).
 */
async function askAnswers(task) {
  const questions = task.questions.filter((q) => (q.answer ?? 'user') === 'user');
  const answers = {};
  for (const [i, q] of questions.entries()) {
    const title = `${task.name} — ${i + 1}/${questions.length}`;
    const value = await ask(q, title);
    if (value === undefined) return undefined;
    answers[q.id] = value;
  }
  return answers;
}

async function ask(q, title) {
  const defaults = [].concat(q.default ?? []).map(String);
  switch (q.type) {
    case 'confirm': {
      const yesFirst = q.default !== false;
      const items = [
        { label: 'Yes', value: true },
        { label: 'No', value: false },
      ];
      if (!yesFirst) items.reverse();
      const pick = await vscode.window.showQuickPick(items, { title, placeHolder: q.message, ignoreFocusOut: true });
      return pick?.value;
    }
    case 'select': {
      const items = q.choices.map((c) => ({
        label: c.label,
        description: [c.hint, defaults.includes(c.value) && '(default)'].filter(Boolean).join(' '),
        value: c.value,
      }));
      items.sort((a, b) => Number(defaults.includes(b.value)) - Number(defaults.includes(a.value)));
      const pick = await vscode.window.showQuickPick(items, { title, placeHolder: q.message, ignoreFocusOut: true });
      return pick?.value;
    }
    case 'multiselect': {
      const items = q.choices.map((c) => ({ label: c.label, description: c.hint, value: c.value, picked: defaults.includes(c.value) }));
      for (;;) {
        const picks = await vscode.window.showQuickPick(items, { title, placeHolder: q.message, canPickMany: true, ignoreFocusOut: true });
        if (picks === undefined) return undefined;
        if (q.required && !picks.length) {
          vscode.window.showWarningMessage('Pick at least one choice.');
          continue;
        }
        return picks.map((p) => p.value);
      }
    }
    default:
      return vscode.window.showInputBox({
        title,
        prompt: q.message,
        value: q.default !== undefined ? String(q.default) : '',
        placeHolder: q.placeholder,
        ignoreFocusOut: true,
        validateInput: (v) => (q.required && !v.trim() ? 'An answer is required' : undefined),
      });
  }
}

module.exports = { askAnswers };
