'use strict';
const path = require('path');
const vscode = require('vscode');
const cli = require('./cli');
const { askAnswers } = require('./form');
const { TaskStore, TaskTreeProvider } = require('./tree');
const { answersToArgs, extractDryRunPrompt, findTaskHeaders, GIST_OR_MD_URL } = require('./util');

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  const store = new TaskStore();
  const diagnostics = vscode.languages.createDiagnosticCollection('instructor');
  const tree = vscode.window.createTreeView('instructor.tasks', { treeDataProvider: new TaskTreeProvider(store), showCollapseAll: true });
  context.subscriptions.push(diagnostics, tree);

  store.onDidChange(() => {
    updateDiagnostics(store, diagnostics);
    vscode.commands.executeCommand('setContext', 'instructor.hasTasks', store.allTasks().length > 0);
  });

  let timer;
  const refreshSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => store.refresh(), 300);
  };

  // Refresh when task files change, and after an Instructor terminal closes (install, create, generate…).
  for (const glob of ['**/{INSTRUCTOR,INSTRUCTION}.md', '**/.instructor/**']) {
    const watcher = vscode.workspace.createFileSystemWatcher(glob);
    watcher.onDidCreate(refreshSoon);
    watcher.onDidChange(refreshSoon);
    watcher.onDidDelete(refreshSoon);
    context.subscriptions.push(watcher);
  }
  context.subscriptions.push(
    vscode.window.onDidCloseTerminal((t) => t.name.startsWith('Instructor') && refreshSoon()),
    vscode.workspace.onDidChangeWorkspaceFolders(refreshSoon),
    vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration('instructor') && refreshSoon()),
  );

  const lenses = new TaskCodeLensProvider();
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider({ language: 'markdown' }, lenses),
    vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration('instructor.codeLens') && lenses.changed()),
  );

  const register = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, (...args) => guard(store, () => fn(...args))));

  register('instructor.refresh', () => store.refresh());

  register('instructor.run', async (target) => {
    const picked = await resolveTask(store, target);
    if (!picked) return;
    const style = vscode.workspace.getConfiguration('instructor').get('formStyle');
    if (style === 'terminal') return runTask(picked, []);
    const answers = await askAnswers(picked.task);
    if (answers) runTask(picked, answersToArgs(picked.task.questions, answers));
  });

  register('instructor.runInTerminal', async (target) => {
    const picked = await resolveTask(store, target);
    if (picked) runTask(picked, []);
  });

  register('instructor.preview', async (target) => {
    const picked = await resolveTask(store, target);
    if (!picked) return;
    const answers = await askAnswers(picked.task);
    if (!answers) return;
    const args = [picked.task.name, '--dry-run', ...answersToArgs(picked.task.questions, answers)];
    const res = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `Instructor: building the prompt of ${picked.task.name}…` },
      () => cli.exec(args, picked.folder.uri.fsPath),
    );
    if (res.code !== 0) throw new Error(res.stderr.trim() || res.stdout.trim());
    const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: extractDryRunPrompt(res.stdout) });
    await vscode.window.showTextDocument(doc, { preview: true });
  });

  register('instructor.publish', async (target) => {
    const picked = target ? await resolveTask(store, target) : null;
    const folder = picked?.folder ?? (await pickFolder());
    if (!folder) return;
    cli.runInTerminal(['publish', ...(picked ? [picked.task.name] : [])], folder.uri.fsPath, 'publish');
  });

  register('instructor.remove', async (target) => {
    const picked = await resolveTask(store, target);
    if (!picked) return;
    const { task, folder } = picked;
    const ok = await vscode.window.showWarningMessage(
      `Delete the task "${task.name}"?`,
      { modal: true, detail: `It will be removed from ${path.basename(task.file)} (${task.scope}). This cannot be undone.` },
      'Delete',
    );
    if (ok !== 'Delete') return;
    const res = await cli.exec(['remove', task.name, '--scope', task.scope, '-y'], folder.uri.fsPath);
    if (res.code !== 0) throw new Error(res.stderr.trim() || res.stdout.trim());
    await store.refresh();
    vscode.window.showInformationMessage(`Instructor: task "${task.name}" deleted.`);
  });

  register('instructor.install', async () => {
    const folder = await pickFolder();
    if (!folder) return;
    const url = await vscode.window.showInputBox({
      title: 'Install Instructor tasks',
      prompt: 'Gist URL or URL of a .md file',
      placeHolder: 'https://gist.github.com/user/abc123…',
      ignoreFocusOut: true,
      validateInput: (v) => (GIST_OR_MD_URL.test(v.trim()) ? undefined : 'Expected a gist URL or a .md URL'),
    });
    if (url) cli.runInTerminal(['install', url.trim()], folder.uri.fsPath, 'install');
  });

  register('instructor.generate', async () => {
    const folder = await pickFolder();
    if (!folder) return;
    const description = await vscode.window.showInputBox({
      title: 'Generate a task with AI',
      prompt: 'Describe the task the AI should write',
      placeHolder: 'Add a REST endpoint with validation and tests',
      ignoreFocusOut: true,
      validateInput: (v) => (v.trim() ? undefined : 'Describe the task'),
    });
    if (description) cli.runInTerminal(['generate', description.trim()], folder.uri.fsPath, 'generate');
  });

  register('instructor.create', async () => {
    const folder = await pickFolder();
    if (folder) cli.runInTerminal(['create'], folder.uri.fsPath, 'create');
  });

  register('instructor.init', async () => {
    const folder = await pickFolder();
    if (!folder) return;
    const res = await cli.exec(['init'], folder.uri.fsPath);
    if (res.code !== 0) throw new Error(res.stderr.trim() || res.stdout.trim());
    await store.refresh();
    const data = store.folders.find((f) => f.folder === folder)?.data;
    const file = ['INSTRUCTOR.md', 'INSTRUCTION.md'].map((f) => path.join(data?.root ?? folder.uri.fsPath, f)).find((f) => fileExists(f));
    if (file) await openLocation(file, 1);
  });

  register('instructor.config', async () => {
    const folder = await pickFolder({ optional: true });
    cli.runInTerminal(['config'], folder?.uri.fsPath, 'config');
  });

  register('instructor.login', async () => {
    const folder = await pickFolder({ optional: true });
    cli.runInTerminal(['login'], folder?.uri.fsPath, 'login');
  });

  register('instructor.installCli', () => {
    const terminal = vscode.window.createTerminal({ name: 'Instructor: install CLI', iconPath: new vscode.ThemeIcon('cloud-download') });
    terminal.show();
    terminal.sendText('npm install -g instructor-cli@latest');
  });

  register('instructor.openTask', async (target) => {
    const picked = await resolveTask(store, target);
    if (picked) await openLocation(picked.task.file, picked.task.line ?? 1);
  });

  register('instructor.openLocation', (file, line) => openLocation(file, line));

  checkCliVersion();
  // Exposed for the integration tests.
  return { store, diagnostics, ready: store.refresh() };
}

/** Accepts a tree node, a { task, folder }, a task name (CodeLens) or nothing (quick pick). */
async function resolveTask(store, target) {
  if (target?.task && target?.folder) return { task: target.task, folder: target.folder };
  if (store.folders.length === 0 || store.allTasks().length === 0) await store.refresh();
  const all = store.allTasks();
  if (typeof target === 'string' || target?.name) {
    const name = typeof target === 'string' ? target : target.name;
    const uri = target?.uri;
    const found =
      (uri && all.find((t) => t.task.name === name && vscode.workspace.getWorkspaceFolder(uri) === t.folder)) ?? all.find((t) => t.task.name === name);
    if (!found) throw new Error(`task "${name}" not found — fix the errors shown in the Problems panel, or refresh.`);
    return found;
  }
  if (!all.length) {
    const action = await vscode.window.showInformationMessage('No Instructor task in this workspace.', 'Create INSTRUCTOR.md', 'Install from a gist');
    if (action === 'Create INSTRUCTOR.md') vscode.commands.executeCommand('instructor.init');
    if (action === 'Install from a gist') vscode.commands.executeCommand('instructor.install');
    return undefined;
  }
  const multi = (vscode.workspace.workspaceFolders ?? []).length > 1;
  const pick = await vscode.window.showQuickPick(
    all.map((t) => ({
      label: `$(rocket) ${t.task.name}`,
      description: t.task.description,
      detail: [t.task.scope, multi && t.folder.name].filter(Boolean).join(' · '),
      value: t,
    })),
    { title: 'Instructor: pick a task', matchOnDescription: true },
  );
  return pick?.value;
}

function runTask({ task, folder }, extraArgs) {
  cli.runInTerminal([task.name, ...extraArgs], folder.uri.fsPath, task.name);
}

async function pickFolder({ optional = false } = {}) {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 1) return folders[0];
  if (!folders.length) {
    if (!optional) vscode.window.showWarningMessage('Open a folder first.');
    return undefined;
  }
  const active = vscode.window.activeTextEditor && vscode.workspace.getWorkspaceFolder(vscode.window.activeTextEditor.document.uri);
  return active ?? vscode.window.showWorkspaceFolderPick();
}

function fileExists(file) {
  try {
    return require('fs').statSync(file).isFile();
  } catch {
    return false;
  }
}

async function openLocation(file, line) {
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
  const editor = await vscode.window.showTextDocument(doc);
  const pos = new vscode.Position(Math.max(0, (line ?? 1) - 1), 0);
  editor.selection = new vscode.Selection(pos, pos);
  editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.AtTop);
}

/** CLI errors become red squiggles; template warnings and shadowed tasks become warnings. */
function updateDiagnostics(store, collection) {
  collection.clear();
  const byFile = new Map();
  const add = (file, line, message, severity) => {
    if (!file) return;
    const l = Math.max(0, (line ?? 1) - 1);
    const d = new vscode.Diagnostic(new vscode.Range(l, 0, l, 1000), message, severity);
    d.source = 'instructor';
    byFile.set(file, [...(byFile.get(file) ?? []), d]);
  };
  for (const { data } of store.folders) {
    if (!data) continue;
    for (const e of data.errors) for (const m of e.messages ?? [e.message]) add(e.file, e.line, m, vscode.DiagnosticSeverity.Error);
    for (const t of data.tasks) for (const w of t.warnings ?? []) add(t.file, t.line, w, vscode.DiagnosticSeverity.Warning);
    for (const s of data.shadowed ?? []) {
      add(s.file, s.line, `"${s.name}" is shadowed by the task of the same name in ${path.basename(s.by)}`, vscode.DiagnosticSeverity.Warning);
    }
  }
  for (const [file, list] of byFile) collection.set(vscode.Uri.file(file), list);
}

/** ▶ Run · Preview prompt · Publish, above each task of a Markdown file. */
class TaskCodeLensProvider {
  constructor() {
    this._onDidChange = new vscode.EventEmitter();
    this.onDidChangeCodeLenses = this._onDidChange.event;
  }

  changed() {
    this._onDidChange.fire();
  }

  provideCodeLenses(document) {
    if (!vscode.workspace.getConfiguration('instructor').get('codeLens')) return [];
    const lenses = [];
    for (const { name, line } of findTaskHeaders(document.getText())) {
      const range = new vscode.Range(line, 0, line, 0);
      const target = { name, uri: document.uri };
      lenses.push(
        new vscode.CodeLens(range, { title: `$(play) Run ${name}`, command: 'instructor.run', arguments: [target] }),
        new vscode.CodeLens(range, { title: '$(eye) Preview prompt', command: 'instructor.preview', arguments: [target] }),
        new vscode.CodeLens(range, { title: '$(cloud-upload) Publish', command: 'instructor.publish', arguments: [target] }),
      );
    }
    return lenses;
  }
}

/** Runs a command; CLI problems get actionable messages instead of a stack trace. */
async function guard(store, fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof cli.CliError && (err.kind === 'missing' || err.kind === 'outdated')) {
      const action = await vscode.window.showErrorMessage(
        err.kind === 'missing' ? 'The Instructor CLI was not found.' : `Instructor: ${err.message}.`,
        'Install / update with npm',
        'Set CLI path',
      );
      if (action === 'Install / update with npm') vscode.commands.executeCommand('instructor.installCli');
      if (action === 'Set CLI path') vscode.commands.executeCommand('workbench.action.openSettings', 'instructor.cliPath');
      return undefined;
    }
    vscode.window.showErrorMessage(`Instructor: ${err.message}`);
    return undefined;
  }
}

async function checkCliVersion() {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  try {
    const v = await cli.version(folder);
    if (cli.isOutdated(v)) {
      const action = await vscode.window.showWarningMessage(
        `Instructor: instructor-cli ${v} is installed, ${cli.MIN_CLI} or later is required.`,
        'Update with npm',
      );
      if (action) vscode.commands.executeCommand('instructor.installCli');
    }
  } catch {
    /* reported by the tree view */
  }
}

function deactivate() {}

module.exports = { activate, deactivate };
