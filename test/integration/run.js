'use strict';
// Launches a separate, downloaded VS Code with the extension and a sample workspace.
// Usage: INSTRUCTOR_CLI=<path to the instructor CLI> node test/integration/run.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runTests } = require('@vscode/test-electron');

async function main() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'instructor-ws-'));
  fs.writeFileSync(path.join(workspace, 'package.json'), '{"name":"sample"}');
  fs.writeFileSync(
    path.join(workspace, 'INSTRUCTOR.md'),
    [
      '---',
      'task: greet',
      'description: Say hello',
      'questions:',
      '  - { id: who, type: text, message: Who?, default: world }',
      '  - { id: style, type: select, message: Style?, choices: [a, b], answer: ai }',
      '---',
      '',
      'Hello {{who}} in style {{style}}.',
      '',
      '---',
      'task: broken',
      'questions:',
      '  - { id: x, type: wat, message: X? }',
      '---',
      '',
      'nope',
      '',
    ].join('\n'),
  );
  const settings = path.join(workspace, '.vscode');
  fs.mkdirSync(settings);
  if (process.env.INSTRUCTOR_CLI) {
    fs.writeFileSync(path.join(settings, 'settings.json'), JSON.stringify({ 'instructor.cliPath': process.env.INSTRUCTOR_CLI }));
  }

  await runTests({
    extensionDevelopmentPath: path.resolve(__dirname, '../..'),
    extensionTestsPath: path.resolve(__dirname, 'suite.js'),
    launchArgs: [workspace, '--disable-extensions'],
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
