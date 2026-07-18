import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const execFileAsync = promisify(execFile);

let cachedMainJs = null;
let resolveAttempted = false;

// Resolve webcmd's real entry script once per process and invoke it with
// `node <mainJs> <args>` directly — no shell involved. This sidesteps two
// Windows headaches: (1) the posix `webcmd` shim's cygpath call mangles
// paths under Git Bash, and (2) shelling out through cmd.exe to run the
// `.cmd` wrapper would require shell:true, which is an injection risk for
// args built from user-supplied domains. Falls back to invoking `webcmd`
// through the shell only if resolution fails.
function resolveWebcmdMain() {
  if (resolveAttempted) return cachedMainJs;
  resolveAttempted = true;
  // Windows can't CreateProcess a .cmd file directly (EINVAL) — it has to
  // go through cmd.exe, hence shell:true here. Safe: argv is fixed
  // (['root', '-g']), no user input reaches this call.
  try {
    const npmRoot = execFileSync('npm', ['root', '-g'], { shell: true, encoding: 'utf8' }).trim();
    const mainJs = path.join(npmRoot, '@agentrhq', 'webcmd', 'dist', 'src', 'main.js');
    cachedMainJs = mainJs;
  } catch {
    cachedMainJs = null;
  }
  return cachedMainJs;
}

/**
 * Run `webcmd <...args> -f json` and parse stdout as JSON.
 * Throws with a clean, human-readable message (adapter error envelope
 * message when available) rather than letting a raw stack trace bubble up.
 */
export async function webcmdJson(args) {
  const fullArgs = [...args, '-f', 'json'];
  const mainJs = resolveWebcmdMain();

  // Primary path: process.execPath is a real .exe, not a batch file, so no
  // shell is needed — safe even though fullArgs contains a user-supplied
  // domain (isValidDomain() already restricted it to alnum/dot/hyphen in
  // runCommand before it ever reaches here). Fallback path only runs if
  // main.js resolution failed above; same argv-safety reasoning applies,
  // but it still needs shell:true on Windows to invoke the .cmd shim.
  const run = mainJs
    ? execFileAsync(process.execPath, [mainJs, ...fullArgs], { maxBuffer: 16 * 1024 * 1024 })
    : execFileAsync('webcmd', fullArgs, { shell: true, maxBuffer: 16 * 1024 * 1024 });

  try {
    const { stdout } = await run;
    return JSON.parse(stdout);
  } catch (err) {
    // webcmd's typed-error envelope (code/message/help/exitCode) prints as
    // YAML to STDERR on failure, not stdout. Pull `help:`/`message:` out of
    // whichever stream has it for a readable error instead of a raw stack.
    const combined = `${err?.stderr || ''}\n${err?.stdout || ''}`;
    const helpLine = combined.match(/help:\s*(.+)/)?.[1];
    const messageLine = combined.match(/message:\s*(.+)/)?.[1];
    const reason = helpLine || messageLine || (err?.stderr || '').split('\n')[0] || err.message;
    throw new Error(reason.trim());
  }
}

export function isValidDomain(input) {
  return typeof input === 'string' && /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(input.trim());
}
