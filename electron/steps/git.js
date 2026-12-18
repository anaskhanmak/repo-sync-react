// Git steps: validation, add, commit, push.
// RepoSync never runs "git init", never deletes .git, and never force-pushes.
// If the destination has no .git folder, the Git steps are skipped (the run continues).

const fs = require('fs');
const path = require('path');
const { runCommand } = require('../exec');

const AUTH_ERROR = /authentication failed|could not read username|could not read password|permission denied|access denied|invalid username or password|terminal prompts disabled|error: 403|returned error: 40[13]/i;
const CONFLICT_ERROR = /\[rejected\]|non-fast-forward|fetch first|updates were rejected|failed to push some refs/i;

// Run git inside the destination folder.
async function git(ctx, args, quiet) {
  if (!quiet) ctx.log('info', '> git ' + args.join(' '));
  const result = await runCommand('git', args, {
    cwd: ctx.p.destPath,
    job: ctx.job,
    env: { GIT_TERMINAL_PROMPT: '0' },
  });
  if (!quiet) {
    const output = (result.stdout + '\n' + result.stderr).trim();
    if (output) {
      output.split(/\r?\n/).slice(0, 200).forEach((line) => ctx.log('info', '  ' + line));
    }
  }
  return result;
}

function lines(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

// Path of the ZIP relative to the repo root, or '' when the ZIP is outside the repo.
function zipPathInRepo(p) {
  const outputDir = p.zip.outputDir || p.destPath;
  const zipFile = path.resolve(outputDir, p.zip.fileName || '.env.zip');
  const relative = path.relative(path.resolve(p.destPath), zipFile);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return '';
  return relative.split(path.sep).join('/');
}

// Files that must never be committed.
// .env is always protected. The ZIP is protected only when "Commit .env.zip to Git" is off.
function protectedFiles(p) {
  if (p.zip.commitToGit) return ['.env'];
  const list = ['.env', '.env.zip'];
  const zipRel = zipPathInRepo(p);
  if (zipRel && !list.includes(zipRel)) list.push(zipRel);
  return list;
}

// Add missing ignore rules to .gitignore without touching existing lines.
function ensureGitignore(destPath, entries) {
  const file = path.join(destPath, '.gitignore');
  let content = '';
  if (fs.existsSync(file)) content = fs.readFileSync(file, 'utf8');

  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const existing = content.split(/\r?\n/).map((l) => l.trim());
  const missing = entries.filter((e) => !existing.includes(e) && !existing.includes('/' + e));
  if (missing.length === 0) return [];

  let addition = '';
  if (content.length > 0 && !content.endsWith('\n')) addition += eol;
  if (!existing.includes('# RepoSync - secrets (never commit)')) {
    addition += (content.length > 0 ? eol : '') + '# RepoSync - secrets (never commit)' + eol;
  }
  addition += missing.join(eol) + eol;
  fs.writeFileSync(file, content + addition, 'utf8');
  return missing;
}

// Remove exact lines (e.g. ".env.zip") from .gitignore. Other lines are not touched.
function removeGitignoreEntries(destPath, entries) {
  const file = path.join(destPath, '.gitignore');
  if (!fs.existsSync(file)) return [];
  const content = fs.readFileSync(file, 'utf8');
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const removed = [];
  const kept = content.split(/\r?\n/).filter((line) => {
    const clean = line.trim().replace(/^\//, '');
    if (entries.includes(clean)) {
      removed.push(line.trim());
      return false;
    }
    return true;
  });
  if (removed.length) fs.writeFileSync(file, kept.join(eol), 'utf8');
  return removed;
}

// ---------------- Step: Git Validation ----------------

async function validateGit(ctx) {
  const p = ctx.p;
  const remote = p.git.remote || 'origin';
  const branch = p.branch;

  // No .git folder: keep going. Copy, token and ZIP still run; Git steps are skipped.
  if (!fs.existsSync(path.join(p.destPath, '.git'))) {
    ctx.state.noGit = true;
    const message = 'No .git folder in destination - files will be copied, Git steps will be skipped.';
    ctx.log('warning', message);
    return { status: 'warning', message: 'No .git folder - Git skipped' };
  }

  const inside = await git(ctx, ['rev-parse', '--is-inside-work-tree'], true);
  if (inside.code !== 0) throw new Error('Git could not read the destination repository: ' + inside.stderr.trim());

  const refCheck = await git(ctx, ['check-ref-format', '--branch', branch], true);
  if (refCheck.code !== 0) throw new Error('Invalid branch name: ' + branch);

  // Remote
  const remotes = lines((await git(ctx, ['remote'], true)).stdout);
  ctx.state.hasRemote = remotes.includes(remote);
  let warning = '';
  if (ctx.state.hasRemote) {
    const url = (await git(ctx, ['remote', 'get-url', remote], true)).stdout.trim();
    ctx.log('info', 'Remote: ' + remote + ' -> ' + url);
  } else {
    warning = remotes.length === 0
      ? 'Repository has no remote. Commit will be made but push will be skipped.'
      : 'Remote "' + remote + '" not found (available: ' + remotes.join(', ') + '). Push will be skipped.';
    ctx.log('warning', warning);
  }

  // Branch
  const head = await git(ctx, ['symbolic-ref', '--short', '-q', 'HEAD'], true);
  const current = head.code === 0 ? head.stdout.trim() : '(detached HEAD)';
  ctx.log('info', 'Current branch: ' + current + ', target branch: ' + branch);

  if (current !== branch) {
    const localExists = (await git(ctx, ['show-ref', '--verify', '--quiet', 'refs/heads/' + branch], true)).code === 0;
    const remoteExists = ctx.state.hasRemote &&
      (await git(ctx, ['show-ref', '--verify', '--quiet', 'refs/remotes/' + remote + '/' + branch], true)).code === 0;

    if (ctx.dryRun) {
      ctx.log('info', '[Dry run] Would switch to branch "' + branch + '"' + (localExists || remoteExists ? '' : ' (new branch)'));
    } else {
      let result;
      if (localExists) {
        result = await git(ctx, ['checkout', branch, '--']);
      } else if (remoteExists) {
        result = await git(ctx, ['checkout', '-b', branch, '--track', remote + '/' + branch]);
      } else if (p.git.createBranchIfMissing) {
        result = await git(ctx, ['checkout', '-b', branch]);
      } else {
        throw new Error('Branch "' + branch + '" does not exist and "Create branch if missing" is off.');
      }
      if (result.code !== 0) {
        throw new Error('Could not switch to branch "' + branch + '". Commit or stash local changes in the destination first.');
      }
    }
  }

  if (warning) return { status: 'warning', message: warning };
  return { status: 'success', message: 'Repository OK on branch ' + branch };
}

// ---------------- Step: Git Add ----------------

async function gitAdd(ctx) {
  if (ctx.state.noGit) return { status: 'skipped', message: 'No .git folder - skipped' };
  const p = ctx.p;
  const secretFiles = protectedFiles(p);

  if (ctx.dryRun) {
    const status = await git(ctx, ['status', '--porcelain'], true);
    const changed = lines(status.stdout);
    ctx.log('info', '[Dry run] Current uncommitted changes in destination: ' + changed.length);
    changed.slice(0, 200).forEach((l) => ctx.log('info', '  ' + l));
    ctx.log('info', '[Dry run] Files from the copy step above will also be committed.');
    ctx.log('info', '[Dry run] Always excluded from Git: ' + secretFiles.join(', '));
    if (p.zip.commitToGit && zipPathInRepo(p)) ctx.log('info', '[Dry run] ' + zipPathInRepo(p) + ' will be committed and pushed.');
    return { status: 'success', message: changed.length + ' existing change(s) + copied files' };
  }

  // 1. Make sure .gitignore protects the secret files.
  const added = ensureGitignore(p.destPath, secretFiles);
  if (added.length) ctx.log('info', 'Added to .gitignore: ' + added.join(', '));

  // The ZIP should go to Git: take it out of .gitignore.
  const zipRel = zipPathInRepo(p);
  if (p.zip.commitToGit && zipRel) {
    const removed = removeGitignoreEntries(p.destPath, ['.env.zip', zipRel]);
    if (removed.length) ctx.log('info', 'Removed from .gitignore so the ZIP can be committed: ' + removed.join(', '));
  }

  // 2. If a secret file was committed before, stop tracking it (the file stays on disk).
  const tracked = lines((await git(ctx, ['ls-files', '--', ...secretFiles], true)).stdout);
  if (tracked.length) {
    await git(ctx, ['rm', '--cached', '-q', '--ignore-unmatch', '--', ...tracked]);
    ctx.log('warning', 'These files were tracked by Git and are now untracked: ' + tracked.join(', ') +
      '. They still exist in older commits - rotate the token if this repository is shared.');
  }

  // 3. Stage everything else.
  const add = await git(ctx, ['add', '.']);
  if (add.code !== 0) throw new Error('git add failed: ' + add.stderr.trim());

  // Add the ZIP even if another rule (like *.zip) ignores it.
  if (p.zip.commitToGit && zipRel && fs.existsSync(path.join(p.destPath, zipRel))) {
    await git(ctx, ['add', '-f', '--', zipRel]);
  }

  // 4. Safety net: unstage any .env / zip file that still got staged.
  const staged = lines((await git(ctx, ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], true)).stdout);
  const bad = staged.filter((f) => {
    const base = f.split('/').pop();
    if (base === '.env' || secretFiles.includes(f)) return true;
    return !p.zip.commitToGit && base === '.env.zip';
  });
  if (bad.length) {
    await git(ctx, ['reset', '-q', '--', ...bad], true);
    ctx.log('warning', 'Removed from commit for safety: ' + bad.join(', '));
  }

  const total = lines((await git(ctx, ['diff', '--cached', '--name-only'], true)).stdout).length;
  ctx.log('info', total + ' file(s) staged.');
  return { status: 'success', message: total + ' file(s) staged' };
}

// ---------------- Step: Git Commit ----------------

async function gitCommit(ctx) {
  if (ctx.state.noGit) return { status: 'skipped', message: 'No .git folder - skipped' };
  const message = ctx.p.commitMessage;
  if (!message || !message.trim()) throw new Error('Commit message is empty.');

  if (ctx.dryRun) {
    ctx.log('info', '[Dry run] Would commit with message: "' + message + '"');
    return { status: 'success', message: 'Would commit' };
  }

  const nothing = await git(ctx, ['diff', '--cached', '--quiet'], true);
  if (nothing.code === 0) {
    ctx.log('info', 'No changes to commit. Destination is already up to date.');
    return { status: 'skipped', message: 'Nothing to commit' };
  }

  const commit = await git(ctx, ['commit', '-m', message]);
  if (commit.code !== 0) {
    const output = commit.stdout + commit.stderr;
    if (/tell me who you are|user\.email|user\.name/i.test(output)) {
      throw new Error('Git user is not configured. Run: git config --global user.name "Your Name" and git config --global user.email "you@example.com"');
    }
    throw new Error('git commit failed: ' + output.trim().split(/\r?\n/).pop());
  }

  const hash = (await git(ctx, ['rev-parse', '--short', 'HEAD'], true)).stdout.trim();
  ctx.state.commitHash = hash;
  return { status: 'success', message: 'Committed ' + hash };
}

// ---------------- Step: Git Push ----------------

async function gitPush(ctx) {
  const p = ctx.p;
  const remote = p.git.remote || 'origin';
  const branch = p.branch;

  if (ctx.state.noGit) return { status: 'skipped', message: 'No .git folder - skipped' };
  if (!p.git.pushEnabled) return { status: 'skipped', message: 'Push disabled in settings' };
  if (!ctx.state.hasRemote) return { status: 'warning', message: 'No remote "' + remote + '" - push skipped' };

  if (ctx.dryRun) {
    const url = (await git(ctx, ['remote', 'get-url', remote], true)).stdout.trim();
    ctx.log('info', '[Dry run] Would push branch "' + branch + '" to ' + remote + ' (' + url + ')');
    return { status: 'success', message: 'Would push to ' + remote + '/' + branch };
  }

  if (p.git.pullBeforePush) {
    const pull = await git(ctx, ['pull', '--rebase', remote, branch]);
    const pullOutput = pull.stdout + pull.stderr;
    if (pull.code !== 0 && !/couldn't find remote ref/i.test(pullOutput)) {
      await git(ctx, ['rebase', '--abort'], true);
      if (AUTH_ERROR.test(pullOutput)) throw new Error('Authentication failed while pulling. Check your Git credentials.');
      throw new Error('Pull before push failed (conflicts). Resolve them manually in the destination repository.');
    }
  }

  const args = ['push'];
  if (p.git.setUpstream) args.push('-u');
  args.push(remote, branch);
  const push = await git(ctx, args);
  const output = push.stdout + push.stderr;

  if (push.code === 0) {
    if (/everything up-to-date/i.test(output)) return { status: 'success', message: 'Already up to date' };
    return { status: 'success', message: 'Pushed to ' + remote + '/' + branch };
  }
  if (AUTH_ERROR.test(output)) {
    throw new Error('Authentication failed. Sign in to Git (for example with Git Credential Manager) and try again.');
  }
  if (CONFLICT_ERROR.test(output)) {
    throw new Error('Push rejected: the remote has newer commits. Pull and merge first, or enable "Pull before push".');
  }
  throw new Error('git push failed: ' + output.trim().split(/\r?\n/).pop());
}

module.exports = { validateGit, gitAdd, gitCommit, gitPush, ensureGitignore, removeGitignoreEntries, protectedFiles, zipPathInRepo };
