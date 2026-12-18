// Validation for everything that comes from the renderer over IPC.
// Anything that ends up as a command-line argument is checked here so it can't
// be turned into an extra Robocopy or Git option.

const path = require('path');

function fail(message) {
  throw new Error(message);
}

function text(value, label, max = 500) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail(label + ' must be text.');
  if (value.length > max) fail(label + ' is too long.');
  return value.trim();
}

function singleLine(value, label, max) {
  const result = text(value, label, max);
  if (/[\r\n\0]/.test(result)) fail(label + ' must be a single line.');
  return result;
}

function number(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function folder(value, label) {
  const result = singleLine(value, label, 1000);
  if (result && !path.isAbsolute(result)) fail(label + ' must be a full folder path.');
  return result;
}

function branchName(value) {
  const result = singleLine(value, 'Branch', 200);
  if (result && (!/^[A-Za-z0-9._/-]+$/.test(result) || result.startsWith('-') || result.includes('..'))) {
    fail('Branch name "' + result + '" is not valid.');
  }
  return result;
}

function remoteName(value) {
  const result = singleLine(value, 'Remote', 100) || 'origin';
  if (!/^[A-Za-z0-9._-]+$/.test(result) || result.startsWith('-')) fail('Remote name "' + result + '" is not valid.');
  return result;
}

function zipFileName(value) {
  let result = singleLine(value, 'ZIP filename', 150) || '.env.zip';
  if (/[\\/:*?"<>|]/.test(result) || result.startsWith('-')) fail('ZIP filename "' + result + '" is not valid.');
  if (!result.toLowerCase().endsWith('.zip')) result += '.zip';
  return result;
}

// Exclusion lists for Robocopy. Entries can't start with "/" or "-" (those would be Robocopy switches).
function excludeList(value, label) {
  let items = value;
  if (typeof items === 'string') items = items.split(',');
  if (!Array.isArray(items)) return [];
  return items.slice(0, 200).map((item) => singleLine(item, label, 260)).filter(Boolean).map((item) => {
    if (item.startsWith('/') || item.startsWith('-')) fail(label + ' entry "' + item + '" is not allowed.');
    return item;
  });
}

function copySettings(c = {}) {
  return {
    excludeDirs: excludeList(c.excludeDirs, 'Excluded folder'),
    excludeFiles: excludeList(c.excludeFiles, 'Excluded file'),
    threads: number(c.threads, 1, 128, 8),
    retries: number(c.retries, 0, 100, 2),
    waitSeconds: number(c.waitSeconds, 0, 300, 2),
  };
}

function envSettings(e = {}) {
  const tokenKey = singleLine(e.tokenKey, 'Token variable name', 100) || 'TOKEN';
  if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(tokenKey)) fail('Token variable name "' + tokenKey + '" is not valid.');
  return {
    tokenKey,
    placeholder: singleLine(e.placeholder, 'Placeholder', 200) || 'your_token_here',
    createEnvIfMissing: !!e.createEnvIfMissing,
    updateExample: e.updateExample !== false,
    exampleUsesRealToken: e.exampleUsesRealToken !== false,
  };
}

function zipSettings(z = {}) {
  return {
    enabled: z.enabled !== false,
    fileName: zipFileName(z.fileName),
    outputDir: folder(z.outputDir, 'ZIP output folder'),
    overwrite: z.overwrite === 'ask' ? 'ask' : 'always',
    encrypt: !!z.encrypt,
    commitToGit: z.commitToGit !== false,
  };
}

function gitSettings(g = {}) {
  return {
    remote: remoteName(g.remote),
    pushEnabled: g.pushEnabled !== false,
    createBranchIfMissing: !!g.createBranchIfMissing,
    pullBeforePush: !!g.pullBeforePush,
    setUpstream: g.setUpstream !== false,
  };
}

function inherit(i = {}) {
  return {
    token: !!i.token,
    commitMessage: !!i.commitMessage,
    branch: !!i.branch,
    copy: !!i.copy,
    env: !!i.env,
    zip: !!i.zip,
    git: !!i.git,
  };
}

function project(input) {
  if (!input || typeof input !== 'object') fail('Invalid project data.');
  const name = singleLine(input.name, 'Project name', 120);
  if (!name) fail('Project name is required.');
  return {
    id: singleLine(input.id, 'Project id', 100),
    name,
    sourcePath: folder(input.sourcePath, 'Source folder'),
    destPath: folder(input.destPath, 'Destination folder'),
    enabled: input.enabled !== false,
    commitMessage: text(input.commitMessage, 'Commit message', 2000),
    branch: branchName(input.branch),
    copy: copySettings(input.copy),
    env: envSettings(input.env),
    zip: zipSettings(input.zip),
    git: gitSettings(input.git),
    inherit: inherit(input.inherit),
  };
}

function settings(input) {
  if (!input || typeof input !== 'object') fail('Invalid settings data.');
  const d = input.defaults || {};
  return {
    theme: input.theme === 'light' ? 'light' : 'dark',
    concurrency: number(input.concurrency, 1, 8, 2),
    defaults: {
      commitMessage: text(d.commitMessage, 'Default commit message', 2000),
      branch: branchName(d.branch) || 'main',
      zipFileName: zipFileName(d.zipFileName),
      copy: copySettings(d.copy),
      env: envSettings(d.env),
      zip: zipSettings(d.zip),
      git: gitSettings(d.git),
    },
  };
}

// undefined = keep the stored secret, '' = remove it, text = save it.
function secret(value, label) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') fail(label + ' must be text.');
  if (value.length > 4096) fail(label + ' is too long.');
  if (/[\r\n\0]/.test(value)) fail(label + ' cannot contain line breaks.');
  return value;
}

function idList(value) {
  if (!Array.isArray(value)) fail('Invalid project list.');
  return value.filter((id) => typeof id === 'string' && id.length < 100);
}

module.exports = { project, settings, secret, idList, folder };
