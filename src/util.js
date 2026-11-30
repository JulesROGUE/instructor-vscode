'use strict';
// Pure helpers (no `vscode` import) so they can be unit-tested with node --test.

/** Shell family of a terminal, from its executable path. */
function shellKind(shellPath, platform = process.platform) {
  const s = String(shellPath || '').toLowerCase();
  if (/(pwsh|powershell)(\.exe)?$/.test(s)) return 'pwsh';
  if (/(^|[\\/])cmd(\.exe)?$/.test(s)) return 'cmd';
  if (!s) return platform === 'win32' ? 'pwsh' : 'posix';
  return 'posix';
}

/** Quotes one argument for the given shell (values typed in forms may contain anything). */
function quoteArg(arg, kind) {
  const s = String(arg);
  if (/^[\w./\\:=-]+$/.test(s) && !s.startsWith('@')) return s;
  if (kind === 'pwsh') return `'${s.replace(/'/g, "''")}'`;
  if (kind === 'cmd') return `"${s.replace(/"/g, '""')}"`;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Full command line to type in a terminal. */
function commandLine(cli, args, kind) {
  const head = quoteArg(cli, kind);
  const prefix = kind === 'pwsh' && head !== cli ? '& ' : '';
  return [prefix + head, ...args.map((a) => quoteArg(a, kind))].join(' ');
}

/** `task:` headers of a Markdown file: [{ name, line }] (0-based line of the opening `---`). */
function findTaskHeaders(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== '---') continue;
    let j = i + 1;
    while (j < lines.length && lines[j].trim() === '') j++;
    const m = j < lines.length && lines[j].match(/^task\s*:\s*['"]?([^'"\s#]+)/);
    if (!m) continue;
    out.push({ name: m[1], line: i });
    let k = j;
    while (k < lines.length && lines[k].trim() !== '---') k++;
    i = k;
  }
  return out;
}

/** `--set id=value` arguments from form answers. */
function answersToArgs(questions, answers) {
  const args = [];
  for (const q of questions) {
    if (!(q.id in answers)) continue;
    const v = answers[q.id];
    const value = q.type === 'confirm' ? (v ? 'yes' : 'no') : Array.isArray(v) ? v.join(',') : String(v);
    args.push('-s', `${q.id}=${value}`);
  }
  return args;
}

/** Prompt printed by `instructor <task> --dry-run` (what follows the dry-run notice). */
function extractDryRunPrompt(stdout) {
  const lines = stdout.replace(/\r\n?/g, '\n').split('\n');
  const idx = lines.findIndex((l) => l.includes('--dry-run: prompt generated'));
  return (idx === -1 ? stdout : lines.slice(idx + 1).join('\n')).trim();
}

/** -1, 0 or 1, for "x.y.z" versions. */
function compareVersions(a, b) {
  const pa = String(a).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
  return 0;
}

const GIST_OR_MD_URL = /^https?:\/\/(gist\.github(usercontent)?\.com\/\S+|\S+\.md(\?\S*)?)$/i;

module.exports = { shellKind, quoteArg, commandLine, findTaskHeaders, answersToArgs, extractDryRunPrompt, compareVersions, GIST_OR_MD_URL };
