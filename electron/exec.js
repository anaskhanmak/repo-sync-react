// Safe process execution.
// We always pass arguments as an array and never use a shell, so user input
// (paths, branch names, commit messages) can't be turned into shell commands.

const { spawn } = require('child_process');

class CancelledError extends Error {
  constructor() {
    super('Cancelled by user');
    this.cancelled = true;
  }
}

// Run a command and collect its output.
// options.job: the running job. Stop/Cancel only kills a process when that is
// safe (Robocopy). Git commands are allowed to finish so the repo is never left
// in a half-written state.
// options.onLine: called for every output line (stdout + stderr).
function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const job = options.job;
    if (job && job.cancelled) {
      reject(new CancelledError());
      return;
    }

    let child;
    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: { ...process.env, ...(options.env || {}) },
        shell: false,
        windowsHide: true,
      });
    } catch (err) {
      reject(err);
      return;
    }

    if (job) job.child = child;

    let stdout = '';
    let stderr = '';
    let stdoutRest = '';
    let stderrRest = '';

    function handleChunk(chunk, isError) {
      const text = chunk.toString();
      if (isError) stderr += text;
      else stdout += text;
      if (!options.onLine) return;

      let rest = (isError ? stderrRest : stdoutRest) + text;
      const lines = rest.split(/\r?\n/);
      rest = lines.pop();
      if (isError) stderrRest = rest;
      else stdoutRest = rest;
      lines.forEach((line) => options.onLine(line));
    }

    child.stdout.on('data', (chunk) => handleChunk(chunk, false));
    child.stderr.on('data', (chunk) => handleChunk(chunk, true));

    child.on('error', (err) => {
      if (job) job.child = null;
      if (err.code === 'ENOENT') {
        reject(new Error('"' + command + '" was not found. Make sure it is installed and in PATH.'));
      } else {
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (job) job.child = null;
      if (options.onLine) {
        if (stdoutRest) options.onLine(stdoutRest);
        if (stderrRest) options.onLine(stderrRest);
      }
      // Only report "cancelled" if we actually stopped this process.
      if (job && job.killed) {
        reject(new CancelledError());
        return;
      }
      resolve({ code, stdout, stderr });
    });
  });
}

// Hide secrets in any text before it is logged or stored.
function maskText(text, secrets) {
  let result = String(text == null ? '' : text);
  (secrets || []).forEach((secret) => {
    if (secret && secret.length >= 3) {
      result = result.split(secret).join('••••••');
    }
  });
  // Hide credentials embedded in URLs, e.g. https://user:token@github.com
  result = result.replace(/(\/\/)[^/\s@]+@/g, '$1••••••@');
  return result;
}

module.exports = { runCommand, maskText, CancelledError };
