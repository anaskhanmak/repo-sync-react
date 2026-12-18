// Step: File Copying with Robocopy.
//
// Robocopy options used:
//   /E          copy all sub folders (including empty ones)
//   /XD .git    never copy the source .git and never touch the destination .git
//   /XX         ignore files that only exist in the destination (they are kept, not deleted)
//   No /MIR and no /PURGE, so nothing in the destination is ever deleted.

const fs = require('fs');
const path = require('path');
const { runCommand } = require('../exec');

const COPY_CLASSES = ['New File', 'Newer', 'Older', 'Changed', 'Modified'];
const MAX_LOGGED_FILES = 500;

const EXIT_CODES = {
  0: 'No changes - destination already matches source',
  1: 'Files copied successfully',
  2: 'Extra files found in destination (kept)',
  3: 'Files copied, extra destination files kept',
  4: 'Some mismatched files or folders detected',
  5: 'Files copied, some mismatches detected',
  6: 'Extra and mismatched files detected',
  7: 'Files copied with extra and mismatched files',
};

// Robocopy treats a trailing backslash inside quotes badly, so remove it (except for "C:\").
function cleanPath(p) {
  let result = path.resolve(p);
  if (result.length > 3) result = result.replace(/[\\/]+$/, '');
  return result;
}

function buildArgs(p, listOnly) {
  const c = p.copy;
  const args = [cleanPath(p.sourcePath), cleanPath(p.destPath), '/E', '/XX',
    '/R:' + Number(c.retries || 0), '/W:' + Number(c.waitSeconds || 0),
    '/NP', '/NDL', '/FP', '/BYTES'];

  const threads = Number(c.threads || 1);
  if (threads > 1) args.push('/MT:' + Math.min(threads, 128));

  args.push('/XD', '.git');
  (c.excludeDirs || []).filter(Boolean).forEach((d) => args.push(d));

  const excludeFiles = (c.excludeFiles || []).filter(Boolean);
  if (excludeFiles.length) args.push('/XF', ...excludeFiles);

  if (listOnly) args.push('/L', '/NJH', '/NJS');
  return args;
}

// Parse a Robocopy file line, e.g. "\t    New File  \t\t     123\tC:\src\a.txt"
function parseFileLine(line) {
  const parts = line.split('\t').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  if (!COPY_CLASSES.includes(parts[0])) return null;
  return { kind: parts[0], file: parts[parts.length - 1] };
}

function readGitignoreLines(destPath) {
  const file = path.join(destPath, '.gitignore');
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, 'utf8').split(/\r?\n/);
}

// If the source .gitignore replaced the destination one, add back any lines that were lost.
function restoreGitignoreLines(ctx, oldLines) {
  if (!oldLines) return;
  const file = path.join(ctx.p.destPath, '.gitignore');
  const content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const current = content.split(/\r?\n/).map((l) => l.trim());
  const missing = oldLines.map((l) => l.trim()).filter((l) => l && !current.includes(l));
  if (missing.length === 0) return;

  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  let addition = content && !content.endsWith('\n') ? eol : '';
  addition += eol + '# Kept from previous destination .gitignore' + eol + missing.join(eol) + eol;
  fs.writeFileSync(file, content + addition, 'utf8');
  ctx.log('info', 'Kept ' + missing.length + ' existing .gitignore entr' + (missing.length === 1 ? 'y' : 'ies') + '.');
}

// List the files Robocopy would copy (does not change anything).
async function listFiles(ctx) {
  const files = [];
  const result = await runCommand('robocopy', buildArgs(ctx.p, true), {
    job: ctx.job,
    onLine: (line) => {
      const item = parseFileLine(line);
      if (item) files.push(item);
    },
  });
  if (result.code >= 8) {
    throw new Error('Robocopy could not read the folders (exit code ' + result.code + '). ' + lastLines(result.stdout));
  }
  return files;
}

function lastLines(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-3).join(' ');
}

async function copyFiles(ctx) {
  if (process.platform !== 'win32') throw new Error('Robocopy is only available on Windows.');

  ctx.log('info', 'Scanning files...');
  const planned = await listFiles(ctx);
  ctx.log('info', planned.length + ' file(s) need to be copied.');

  if (ctx.dryRun) {
    planned.slice(0, MAX_LOGGED_FILES).forEach((f) => ctx.log('info', '  [' + f.kind + '] ' + f.file));
    if (planned.length > MAX_LOGGED_FILES) ctx.log('info', '  ...and ' + (planned.length - MAX_LOGGED_FILES) + ' more');
    ctx.log('info', '[Dry run] Destination .git folder will be preserved. No files will be deleted.');
    return { status: 'success', message: planned.length + ' file(s) would be copied' };
  }

  if (planned.length === 0) {
    ctx.setProgress(100);
    return { status: 'success', message: 'No changes - already up to date' };
  }

  const oldGitignore = readGitignoreLines(ctx.p.destPath);
  let copied = 0;

  const result = await runCommand('robocopy', buildArgs(ctx.p, false), {
    job: ctx.job,
    onLine: (line) => {
      const item = parseFileLine(line);
      if (item) {
        copied += 1;
        if (copied <= MAX_LOGGED_FILES) ctx.log('info', '  ' + item.kind + ': ' + item.file);
        if (copied === MAX_LOGGED_FILES + 1) ctx.log('info', '  (more files are being copied, not all are listed)');
        ctx.setProgress(Math.min(99, Math.round((copied / planned.length) * 100)));
      } else if (/ERROR \d+/.test(line)) {
        ctx.log('error', line.trim());
      }
    },
  });

  if (result.code >= 8) {
    throw new Error('Robocopy failed with exit code ' + result.code + '. Some files could not be copied. ' + lastLines(result.stdout));
  }

  restoreGitignoreLines(ctx, oldGitignore);
  ctx.setProgress(100);
  const text = EXIT_CODES[result.code] || 'Completed';
  ctx.log('info', 'Robocopy exit code ' + result.code + ': ' + text);
  const status = result.code >= 4 ? 'warning' : 'success';
  return { status, message: copied + ' file(s) copied' };
}

module.exports = { copyFiles, buildArgs, parseFileLine };
