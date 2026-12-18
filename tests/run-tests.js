// Basic tests for the core logic (no Electron needed).
// Run with: npm test   (requires git in PATH)

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { setEnvValue, updateEnvFiles } = require('../electron/steps/env');
const { validateGit, gitAdd, gitCommit, gitPush, ensureGitignore } = require('../electron/steps/git');
const { maskText } = require('../electron/exec');
const { buildArgs, parseFileLine } = require('../electron/steps/copy');
const validate = require('../electron/validate');

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ok  ' + name);
  } catch (err) {
    console.error('  FAIL ' + name + '\n       ' + err.stack);
    process.exitCode = 1;
  }
}

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'reposync-' + name + '-'));
}

function sh(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function makeCtx(p, logs) {
  return {
    p,
    job: { cancelled: false },
    dryRun: false,
    state: {},
    log: (level, message) => logs.push(level + ': ' + message),
    setProgress: () => {},
    askOverwrite: async () => true,
  };
}

(async () => {
  console.log('env');

  await test('replaces TOKEN and keeps other variables + CRLF', () => {
    const input = 'A=1\r\nTOKEN=old\r\nB=2\r\n';
    const out = setEnvValue(input, 'TOKEN', 'new$&token');
    assert.strictEqual(out.text, 'A=1\r\nTOKEN=new$&token\r\nB=2\r\n');
    assert.strictEqual(out.replaced, true);
  });

  await test('keeps quotes and export prefix', () => {
    const out = setEnvValue('export TOKEN="abc"\nX=1', 'TOKEN', 'zzz');
    assert.strictEqual(out.text, 'export TOKEN="zzz"\nX=1');
  });

  await test('does not touch similar keys', () => {
    const out = setEnvValue('MY_TOKEN=a\nTOKEN_X=b\n', 'TOKEN', 'z');
    assert.strictEqual(out.text, 'MY_TOKEN=a\nTOKEN_X=b\nTOKEN=z\n');
    assert.strictEqual(out.replaced, false);
  });

  await test('updates .env and .env.example, keeps UTF-8 BOM, never logs token', async () => {
    const dir = tempDir('env');
    fs.writeFileSync(path.join(dir, '.env'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('DB=x\nTOKEN=old\n')]));
    fs.writeFileSync(path.join(dir, '.env.example'), 'DB=\nTOKEN=\n');
    const logs = [];
    const ctx = makeCtx({ destPath: dir, sourcePath: dir, token: 'SECRET123',
      env: { tokenKey: 'TOKEN', placeholder: 'your_token_here', createEnvIfMissing: true, updateExample: true, exampleUsesRealToken: false } }, logs);
    const result = await updateEnvFiles(ctx);
    assert.strictEqual(result.status, 'success');
    const env = fs.readFileSync(path.join(dir, '.env'));
    assert.deepStrictEqual([...env.slice(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.strictEqual(env.slice(3).toString(), 'DB=x\nTOKEN=SECRET123\n');
    assert.strictEqual(fs.readFileSync(path.join(dir, '.env.example'), 'utf8'), 'DB=\nTOKEN=your_token_here\n');
    assert.ok(!logs.join('\n').includes('SECRET123'));
  });

  await test('.env.example gets the same real token when enabled', async () => {
    const dir = tempDir('env3');
    fs.writeFileSync(path.join(dir, '.env'), 'TOKEN=old\n');
    fs.writeFileSync(path.join(dir, '.env.example'), 'TOKEN=\nX=1\n');
    const logs = [];
    const ctx = makeCtx({ destPath: dir, sourcePath: dir, token: 'REAL777',
      env: { tokenKey: 'TOKEN', placeholder: 'p', createEnvIfMissing: true, updateExample: true, exampleUsesRealToken: true } }, logs);
    await updateEnvFiles(ctx);
    assert.strictEqual(fs.readFileSync(path.join(dir, '.env.example'), 'utf8'), 'TOKEN=REAL777\nX=1\n');
    assert.ok(!logs.join('\n').includes('REAL777'));
  });

  await test('missing .env.example gives a warning, not a failure', async () => {
    const dir = tempDir('env2');
    const ctx = makeCtx({ destPath: dir, sourcePath: dir, token: 'T',
      env: { tokenKey: 'TOKEN', placeholder: 'p', createEnvIfMissing: true, updateExample: true } }, []);
    const result = await updateEnvFiles(ctx);
    assert.strictEqual(result.status, 'warning');
    assert.ok(fs.existsSync(path.join(dir, '.env')));
  });

  console.log('security');

  await test('masks secrets and URL credentials', () => {
    const out = maskText('push https://user:abc@github.com token=SECRET1', ['SECRET1']);
    assert.ok(!out.includes('SECRET1'));
    assert.ok(!out.includes('user:abc'));
  });

  await test('rejects Robocopy switches in exclude lists', () => {
    assert.throws(() => validate.project({ name: 'x', copy: { excludeDirs: ['/PURGE'] } }));
    assert.throws(() => validate.project({ name: 'x', branch: '--force' }));
  });

  await test('robocopy args never use /MIR or /PURGE and exclude .git', () => {
    const args = buildArgs({ sourcePath: '/a', destPath: '/b', copy: { excludeDirs: ['node_modules'], excludeFiles: [], threads: 8, retries: 1, waitSeconds: 1 } }, false);
    assert.ok(!args.includes('/MIR') && !args.includes('/PURGE'));
    assert.ok(args.includes('/XD') && args[args.indexOf('/XD') + 1] === '.git');
  });

  await test('parses robocopy file lines', () => {
    const item = parseFileLine('\t    New File  \t\t     123\tC:\\src\\a.txt');
    assert.deepStrictEqual(item, { kind: 'New File', file: 'C:\\src\\a.txt' });
    assert.strictEqual(parseFileLine('   Total    Copied'), null);
  });

  await test('gitignore keeps existing entries and adds secrets once', () => {
    const dir = tempDir('gi');
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules\r\n.env\r\n');
    ensureGitignore(dir, ['.env', '.env.zip']);
    ensureGitignore(dir, ['.env', '.env.zip']);
    const text = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8');
    assert.ok(text.startsWith('node_modules\r\n.env\r\n'));
    assert.strictEqual(text.split('.env.zip').length - 1, 1);
  });

  console.log('git workflow');

  await test('commit + push excludes .env and .env.zip, even if previously tracked', async () => {
    const remote = tempDir('remote');
    sh(remote, 'init', '--bare', '-q', '-b', 'main');
    const dest = tempDir('dest');
    sh(dest, 'init', '-q', '-b', 'main');
    sh(dest, 'config', 'user.email', 'test@example.com');
    sh(dest, 'config', 'user.name', 'Test');
    sh(dest, 'remote', 'add', 'origin', remote);
    // Simulate a repo where .env was committed by mistake earlier.
    fs.writeFileSync(path.join(dest, '.env'), 'TOKEN=leaked\n');
    fs.writeFileSync(path.join(dest, 'readme.md'), 'v1\n');
    sh(dest, 'add', '.');
    sh(dest, 'commit', '-q', '-m', 'initial');

    // New synced content
    fs.writeFileSync(path.join(dest, 'readme.md'), 'v2\n');
    fs.writeFileSync(path.join(dest, '.env'), 'TOKEN=SECRET999\n');
    fs.writeFileSync(path.join(dest, '.env.zip'), 'zip');
    fs.mkdirSync(path.join(dest, 'sub'));
    fs.writeFileSync(path.join(dest, 'sub', '.env'), 'TOKEN=nested\n');

    const logs = [];
    const ctx = makeCtx({ destPath: dest, sourcePath: dest, branch: 'main', commitMessage: 'Sync test',
      zip: { fileName: '.env.zip', outputDir: '', commitToGit: false },
      git: { remote: 'origin', pushEnabled: true, createBranchIfMissing: true, pullBeforePush: false, setUpstream: true } }, logs);

    assert.strictEqual((await validateGit(ctx)).status, 'success');
    await gitAdd(ctx);
    assert.strictEqual((await gitCommit(ctx)).status, 'success');
    assert.strictEqual((await gitPush(ctx)).status, 'success');

    const files = sh(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n').filter(Boolean);
    assert.ok(files.includes('readme.md'));
    assert.ok(files.includes('.gitignore'));
    assert.ok(!files.includes('.env'), '.env must not be in the pushed tree');
    assert.ok(!files.includes('.env.zip'));
    assert.ok(!files.includes('sub/.env'));
    assert.ok(fs.existsSync(path.join(dest, '.env')), '.env must stay on disk');

    // Second run with no changes: commit is skipped gracefully.
    await gitAdd(ctx);
    assert.strictEqual((await gitCommit(ctx)).status, 'skipped');
  });

  await test('.env.zip is pushed (and removed from .gitignore) when commitToGit is on', async () => {
    const remote = tempDir('remote2');
    sh(remote, 'init', '--bare', '-q', '-b', 'main');
    const dest = tempDir('dest2');
    sh(dest, 'init', '-q', '-b', 'main');
    sh(dest, 'config', 'user.email', 't@e.com');
    sh(dest, 'config', 'user.name', 'T');
    sh(dest, 'remote', 'add', 'origin', remote);
    fs.writeFileSync(path.join(dest, '.gitignore'), 'vendor\n*.zip\n# RepoSync - secrets (never commit)\n.env\n.env.zip\n');
    fs.writeFileSync(path.join(dest, '.env'), 'TOKEN=S\n');
    fs.writeFileSync(path.join(dest, '.env.zip'), 'zip');
    fs.writeFileSync(path.join(dest, 'a.txt'), 'a');
    const ctx = makeCtx({ destPath: dest, branch: 'main', commitMessage: 'zip',
      zip: { fileName: '.env.zip', outputDir: '', commitToGit: true },
      git: { remote: 'origin', pushEnabled: true, createBranchIfMissing: true, setUpstream: true } }, []);
    await validateGit(ctx);
    await gitAdd(ctx);
    await gitCommit(ctx);
    assert.strictEqual((await gitPush(ctx)).status, 'success');
    const files = sh(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n');
    assert.ok(files.includes('.env.zip'), '.env.zip must be pushed');
    assert.ok(!files.includes('.env'), '.env must never be pushed');
    const gi = fs.readFileSync(path.join(dest, '.gitignore'), 'utf8');
    assert.ok(!gi.split('\n').includes('.env.zip') && gi.includes('*.zip') && gi.includes('vendor'));
  });

  await test('creates the configured branch and handles missing remote', async () => {
    const dest = tempDir('noremote');
    sh(dest, 'init', '-q', '-b', 'main');
    sh(dest, 'config', 'user.email', 't@e.com');
    sh(dest, 'config', 'user.name', 'T');
    fs.writeFileSync(path.join(dest, 'a.txt'), 'a');
    sh(dest, 'add', '.');
    sh(dest, 'commit', '-q', '-m', 'init');
    const ctx = makeCtx({ destPath: dest, branch: 'release/v2', commitMessage: 'x', zip: { fileName: '.env.zip' },
      git: { remote: 'origin', pushEnabled: true, createBranchIfMissing: true } }, []);
    assert.strictEqual((await validateGit(ctx)).status, 'warning');
    assert.strictEqual(sh(dest, 'symbolic-ref', '--short', 'HEAD').trim(), 'release/v2');
    assert.strictEqual((await gitPush(ctx)).status, 'warning');
  });

  await test('missing .git does not stop the run: Git steps are skipped', async () => {
    const dest = tempDir('nogit');
    const ctx = makeCtx({ destPath: dest, branch: 'main', commitMessage: 'x', zip: { fileName: '.env.zip' },
      git: { remote: 'origin', pushEnabled: true } }, []);
    assert.strictEqual((await validateGit(ctx)).status, 'warning');
    assert.strictEqual((await gitAdd(ctx)).status, 'skipped');
    assert.strictEqual((await gitCommit(ctx)).status, 'skipped');
    assert.strictEqual((await gitPush(ctx)).status, 'skipped');
    assert.ok(!fs.existsSync(path.join(dest, '.git')), 'must never create a .git folder');
  });

  console.log('\n' + passed + ' test(s) passed' + (process.exitCode ? ', some FAILED' : ''));
})();
