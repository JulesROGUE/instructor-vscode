'use strict';
const path = require('path');
const vscode = require('vscode');
const cli = require('./cli');

const SCOPES = [
  { id: 'project', label: 'Project', icon: 'repo' },
  { id: 'installed', label: 'Installed', icon: 'package' },
  { id: 'global', label: 'Global', icon: 'globe' },
];

/** Workspace folders + what the CLI reports for each one. */
class TaskStore {
  constructor() {
    this.folders = []; // [{ folder, data?, error? }]
    this._onDidChange = new vscode.EventEmitter();
    this.onDidChange = this._onDidChange.event;
  }

  async refresh() {
    const folders = vscode.workspace.workspaceFolders ?? [];
    this.folders = await Promise.all(
      folders.map(async (folder) => {
        try {
          return { folder, data: await cli.listTasks(folder.uri.fsPath) };
        } catch (error) {
          return { folder, error };
        }
      }),
    );
    this._onDidChange.fire();
  }

  /** Every task, with the folder it was listed from. */
  allTasks() {
    return this.folders.flatMap((f) => (f.data?.tasks ?? []).map((task) => ({ task, folder: f.folder })));
  }

  get cliError() {
    return this.folders.find((f) => f.error)?.error;
  }
}

class TaskTreeProvider {
  constructor(store) {
    this.store = store;
    this._onDidChangeTreeData = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    store.onDidChange(() => this._onDidChangeTreeData.fire());
  }

  getTreeItem(node) {
    return node.item;
  }

  getChildren(node) {
    if (node) return node.children ?? [];
    const err = this.store.cliError;
    if (err) return [cliProblemNode(err)];
    const folders = this.store.folders.filter((f) => f.data);
    if (folders.length === 1) return folderChildren(folders[0]);
    return folders.map((f) => {
      const children = folderChildren(f);
      const item = new vscode.TreeItem(f.folder.name, vscode.TreeItemCollapsibleState.Expanded);
      item.iconPath = new vscode.ThemeIcon('root-folder');
      return { item, children };
    }).filter((n) => n.children.length);
  }
}

function folderChildren({ folder, data }) {
  const nodes = [];
  for (const scope of SCOPES) {
    const tasks = data.tasks.filter((t) => t.scope === scope.id);
    if (!tasks.length) continue;
    const item = new vscode.TreeItem(scope.label, vscode.TreeItemCollapsibleState.Expanded);
    item.iconPath = new vscode.ThemeIcon(scope.icon);
    item.description = String(tasks.length);
    nodes.push({ item, children: tasks.map((t) => taskNode(t, folder)) });
  }
  if (data.errors.length) {
    const item = new vscode.TreeItem('Problems', vscode.TreeItemCollapsibleState.Expanded);
    item.iconPath = new vscode.ThemeIcon('error', new vscode.ThemeColor('problemsErrorIcon.foreground'));
    item.description = String(data.errors.length);
    nodes.push({ item, children: data.errors.map(errorNode) });
  }
  return nodes;
}

function taskNode(task, folder) {
  const item = new vscode.TreeItem(task.name, vscode.TreeItemCollapsibleState.None);
  item.description = task.description;
  item.contextValue = `task.${task.scope}`;
  item.iconPath = new vscode.ThemeIcon(task.warnings?.length ? 'warning' : 'rocket');
  item.tooltip = taskTooltip(task);
  item.command = { command: 'instructor.openTask', title: 'Open', arguments: [{ task, folder }] };
  return { item, task, folder };
}

function taskTooltip(task) {
  const md = new vscode.MarkdownString(undefined, true);
  md.appendMarkdown(`**${task.name}**${task.description ? ` — ${task.description}` : ''}\n\n`);
  const tags = [task.agent && `agent: \`${task.agent}\``, `mode: \`${task.mode ?? 'interactive'}\``].filter(Boolean);
  md.appendMarkdown(`${tags.join(' · ')}\n\n`);
  if (task.questions.length) {
    md.appendMarkdown('**Form**\n\n');
    for (const q of task.questions) {
      const who = q.answer === 'ai' ? ' $(sparkle) _AI_' : q.answer === 'default' ? ' $(lock) _fixed_' : '';
      md.appendMarkdown(`- ${q.message} \`${q.type}\`${who}\n`);
    }
    md.appendMarkdown('\n');
  }
  for (const w of task.warnings ?? []) md.appendMarkdown(`$(warning) ${w}\n\n`);
  md.appendMarkdown(`$(file) ${path.basename(task.file)}:${task.line}`);
  return md;
}

function errorNode(err) {
  const item = new vscode.TreeItem(err.task ?? path.basename(err.file ?? ''), vscode.TreeItemCollapsibleState.None);
  item.description = err.messages?.join('; ');
  item.tooltip = err.message;
  item.iconPath = new vscode.ThemeIcon('error', new vscode.ThemeColor('problemsErrorIcon.foreground'));
  if (err.file) {
    item.command = { command: 'instructor.openLocation', title: 'Open', arguments: [err.file, err.line ?? 1] };
  }
  return { item };
}

function cliProblemNode(err) {
  const outdated = err.kind === 'outdated';
  const missing = err.kind === 'missing';
  const item = new vscode.TreeItem(
    missing ? 'Instructor CLI not found — click to install' : outdated ? `Update instructor-cli (${cli.MIN_CLI}+ required)` : 'Instructor CLI error',
    vscode.TreeItemCollapsibleState.None,
  );
  item.tooltip = err.message;
  item.iconPath = new vscode.ThemeIcon(missing || outdated ? 'cloud-download' : 'error');
  if (missing || outdated) item.command = { command: 'instructor.installCli', title: 'Install' };
  else item.description = err.message;
  return { item };
}

module.exports = { TaskStore, TaskTreeProvider };
