'use strict';
const vscode = require('vscode');
const spawn = require('cross-spawn');
const { commandLine, compareVersions, shellKind } = require('./util');

/** Oldest CLI with `list --json --details`, `remove`, and the project root never climbing to the home folder. */
const MIN_CLI = '0.2.1';

class CliError extends Error {
  constructor(message, kind) {
    super(message);
    this.kind = kind; // 'missing' | 'outdated' | 'failed'
  }
}

const cliPath = () => vscode.workspace.getConfiguration('instructor').get('cliPath') || 'instructor';

function env() {
  const e = { ...process.env, NO_COLOR: '1' };
  delete e.FORCE_COLOR;
  return e;
}

/** Runs the CLI and captures its output (no terminal). */
function exec(args, cwd, { timeout = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(cliPath(), args, { cwd, env: env(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (err) {
      return reject(new CliError(err.message, 'missing'));
    }
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new CliError(err.code === 'ENOENT' ? `"${cliPath()}" not found` : err.message, err.code === 'ENOENT' ? 'missing' : 'failed'));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      // On Windows a missing command run through cmd.exe exits with 1 and "is not recognized".
      if (code !== 0 && /not recognized|command not found|introuvable/i.test(stderr)) {
        return reject(new CliError(`"${cliPath()}" not found`, 'missing'));
      }
      resolve({ code, stdout, stderr });
    });
  });
}

async function version(cwd) {
  const { code, stdout } = await exec(['--version'], cwd, { timeout: 15000 });
  if (code !== 0) throw new CliError('cannot read the CLI version', 'failed');
  return stdout.trim();
}

/** Tasks, errors and shadowed tasks seen from `cwd` (`instructor list --json --details`). */
async function listTasks(cwd) {
  const { code, stdout, stderr } = await exec(['list', '--json', '--details'], cwd);
  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new CliError(`instructor list failed (exit ${code}): ${stderr.trim() || stdout.trim()}`, 'failed');
  }
  if (Array.isArray(data)) throw new CliError(`instructor-cli ${MIN_CLI} or later is required`, 'outdated');
  return data;
}

/** Runs the CLI in a new integrated terminal (interactive commands, agents). */
function runInTerminal(args, cwd, title) {
  const kind = shellKind(vscode.env.shell);
  const terminal = vscode.window.createTerminal({
    name: title ? `Instructor: ${title}` : 'Instructor',
    cwd,
    iconPath: new vscode.ThemeIcon('rocket'),
  });
  terminal.show();
  terminal.sendText(commandLine(cliPath(), args, kind));
  return terminal;
}

const isOutdated = (v) => compareVersions(v, MIN_CLI) < 0;

module.exports = { CliError, MIN_CLI, cliPath, exec, version, listTasks, runInTerminal, isOutdated };
