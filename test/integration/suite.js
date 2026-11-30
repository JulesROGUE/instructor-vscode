'use strict';
// Runs inside VS Code (extension host).
const assert = require('assert');
const path = require('path');
const vscode = require('vscode');
const cli = require('../../src/cli');
const { extractDryRunPrompt } = require('../../src/util');

async function run() {
  const results = [];
  const check = async (name, fn) => {
    try {
      await fn();
      results.push(`ok   ${name}`);
    } catch (err) {
      results.push(`FAIL ${name}: ${err.message}`);
    }
  };

  const ext = vscode.extensions.all.find((e) => e.packageJSON.name === 'instructor-vscode');
  const api = await ext.activate();
  await api.ready;
  const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
  const file = path.join(root, 'INSTRUCTOR.md');

  await check('the CLI lists the valid task', () => {
    const names = api.store.allTasks().map((t) => t.task.name);
    assert.deepStrictEqual(names, ['greet']);
  });

  await check('the invalid task becomes an error diagnostic on its line', () => {
    const diags = vscode.languages.getDiagnostics(vscode.Uri.file(file));
    const err = diags.find((d) => d.severity === vscode.DiagnosticSeverity.Error);
    assert.ok(err, `diagnostics: ${JSON.stringify(diags.map((d) => d.message))}`);
    assert.match(err.message, /unknown type "wat"/);
    assert.strictEqual(err.range.start.line, 10);
  });

  await check('CodeLens: Run / Preview / Publish above each task', async () => {
    const doc = await vscode.workspace.openTextDocument(file);
    await vscode.window.showTextDocument(doc);
    const lenses = await vscode.commands.executeCommand('vscode.executeCodeLensProvider', doc.uri);
    const titles = lenses.map((l) => l.command?.title);
    assert.ok(titles.includes('$(play) Run greet'), JSON.stringify(titles));
    assert.ok(titles.includes('$(eye) Preview prompt'));
    assert.ok(titles.includes('$(cloud-upload) Publish'));
  });

  await check('dry run through the CLI renders the prompt (AI answer placeholder)', async () => {
    const res = await cli.exec(['greet', '--dry-run', '-s', 'who=Jules'], root);
    assert.strictEqual(res.code, 0, res.stderr);
    assert.strictEqual(extractDryRunPrompt(res.stdout), 'Hello Jules in style «AI answer: Style?».');
  });

  await check('all commands are registered', async () => {
    const all = await vscode.commands.getCommands(true);
    for (const id of ['run', 'runInTerminal', 'preview', 'publish', 'install', 'generate', 'create', 'init', 'config', 'login', 'installCli', 'refresh', 'openTask', 'remove']) {
      assert.ok(all.includes(`instructor.${id}`), `instructor.${id}`);
    }
  });

  await check('refresh picks up a new task after the file changes', async () => {
    const fs = require('fs');
    fs.appendFileSync(file, '\n---\ntask: added\n---\n\nAdded.\n');
    await vscode.commands.executeCommand('instructor.refresh');
    assert.ok(api.store.allTasks().some((t) => t.task.name === 'added'));
  });

  await check('remove through the CLI deletes the task and the view follows', async () => {
    const res = await cli.exec(['remove', 'added', '--scope', 'project', '-y'], root);
    assert.strictEqual(res.code, 0, res.stderr);
    await vscode.commands.executeCommand('instructor.refresh');
    assert.ok(!api.store.allTasks().some((t) => t.task.name === 'added'));
    assert.ok(api.store.allTasks().some((t) => t.task.name === 'greet'));
  });

  await check('openTask reveals the task line', async () => {
    const greet = api.store.allTasks().find((t) => t.task.name === 'greet');
    await vscode.commands.executeCommand('instructor.openTask', greet);
    const editor = vscode.window.activeTextEditor;
    assert.strictEqual(path.basename(editor.document.fileName), 'INSTRUCTOR.md');
    assert.strictEqual(editor.selection.active.line, 0);
  });

  console.log(`\n${results.join('\n')}\n`);
  if (results.some((r) => r.startsWith('FAIL'))) throw new Error('integration tests failed');
}

module.exports = { run };
