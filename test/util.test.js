'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {
  shellKind,
  quoteArg,
  commandLine,
  findTaskHeaders,
  answersToArgs,
  extractDryRunPrompt,
  compareVersions,
  GIST_OR_MD_URL,
} = require('../src/util');

test('shellKind', () => {
  assert.equal(shellKind('C:\\Program Files\\PowerShell\\7\\pwsh.exe'), 'pwsh');
  assert.equal(shellKind('C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), 'pwsh');
  assert.equal(shellKind('C:\\Windows\\System32\\cmd.exe'), 'cmd');
  assert.equal(shellKind('/bin/zsh'), 'posix');
  assert.equal(shellKind('C:\\Program Files\\Git\\bin\\bash.exe'), 'posix');
  assert.equal(shellKind('', 'win32'), 'pwsh');
  assert.equal(shellKind('', 'linux'), 'posix');
});

test('quoteArg: plain arguments stay bare, others are quoted per shell', () => {
  assert.equal(quoteArg('add-component', 'pwsh'), 'add-component');
  assert.equal(quoteArg('name=Card', 'posix'), 'name=Card');
  assert.equal(quoteArg("it's a b", 'pwsh'), "'it''s a b'");
  assert.equal(quoteArg("it's a b", 'posix'), `'it'\\''s a b'`);
  assert.equal(quoteArg('say "hi" now', 'cmd'), '"say ""hi"" now"');
  assert.equal(quoteArg('langs=ts,js', 'pwsh'), "'langs=ts,js'"); // a bare comma would build an array in PowerShell
  assert.equal(quoteArg('$(rm -rf x)', 'posix'), "'$(rm -rf x)'");
  assert.equal(quoteArg('$env:X', 'pwsh'), "'$env:X'");
});

test('commandLine: quoted executable path needs & in PowerShell', () => {
  assert.equal(commandLine('instructor', ['run', '-s', 'a=b c'], 'pwsh'), "instructor run -s 'a=b c'");
  assert.equal(commandLine('C:\\My Tools\\instructor.cmd', ['list'], 'pwsh'), "& 'C:\\My Tools\\instructor.cmd' list");
  assert.equal(commandLine('instructor', ['generate', 'add a REST endpoint'], 'posix'), "instructor generate 'add a REST endpoint'");
});

test('findTaskHeaders', () => {
  const text = ['# Doc', '', '---', 'task: one', 'description: x', '---', '', 'Body', '---', '', 'task: "two"', '---', 'b', '---', 'title: not a task', '---'].join('\r\n');
  assert.deepEqual(findTaskHeaders(text), [
    { name: 'one', line: 2 },
    { name: 'two', line: 8 },
  ]);
});

test('answersToArgs', () => {
  const qs = [
    { id: 'name', type: 'text' },
    { id: 'tests', type: 'confirm' },
    { id: 'langs', type: 'multiselect' },
    { id: 'skipped', type: 'text' },
  ];
  assert.deepEqual(answersToArgs(qs, { name: 'Card', tests: false, langs: ['ts', 'js'] }), [
    '-s', 'name=Card', '-s', 'tests=no', '-s', 'langs=ts,js',
  ]);
});

test('extractDryRunPrompt', () => {
  const out = '┌  instructor add\n│\n└  --dry-run: prompt generated, no agent started\n\nCreate Card.\nWith tests.\n';
  assert.equal(extractDryRunPrompt(out), 'Create Card.\nWith tests.');
});

test('compareVersions', () => {
  assert.equal(compareVersions('0.1.9', '0.2.0'), -1);
  assert.equal(compareVersions('0.2.0', '0.2.0'), 0);
  assert.equal(compareVersions('1.0.0', '0.2.0'), 1);
});

test('GIST_OR_MD_URL', () => {
  assert.ok(GIST_OR_MD_URL.test('https://gist.github.com/JulesROGUE/0da087dffa072b08fff78643cd83144c'));
  assert.ok(GIST_OR_MD_URL.test('https://example.com/tasks/INSTRUCTOR.md'));
  assert.ok(!GIST_OR_MD_URL.test('https://example.com/page'));
  assert.ok(!GIST_OR_MD_URL.test('not a url'));
});
