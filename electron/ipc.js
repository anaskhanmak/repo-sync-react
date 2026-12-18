// IPC handlers. The renderer can only call these named actions;
// it never gets access to Node, the file system, or a shell.

const { ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('fs');
const crypto = require('crypto');
const store = require('./store');
const secrets = require('./secrets');
const runner = require('./runner');
const validate = require('./validate');

const DEV_URL = 'http://localhost:5179';

function isTrustedSender(event) {
  const url = (event.senderFrame && event.senderFrame.url) || '';
  return url.startsWith('file://') || url.startsWith(DEV_URL);
}

// Every handler returns { ok, data } or { ok: false, error } so the UI can show clean messages.
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Request rejected.' };
    try {
      const data = await fn(...args);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
}

function mainWindow() {
  return BrowserWindow.getAllWindows()[0];
}

function isRunning(id) {
  const run = runner.getState().runs[id];
  return run && (run.status === 'running' || run.status === 'queued');
}

// Save or delete a secret: undefined = keep, '' = delete, text = save. Returns the new "has" flag.
function applySecret(key, value, currentFlag) {
  if (value === undefined) return currentFlag;
  secrets.setSecret(key, value);
  return value !== '';
}

function exportableProject(p) {
  const copy = { ...p };
  delete copy.hasToken;
  delete copy.hasZipPassword;
  delete copy.lastRun;
  return copy;
}

function exportableSettings(s) {
  const copy = { ...s };
  delete copy.hasGlobalToken;
  delete copy.hasGlobalZipPassword;
  return copy;
}

// After import/restore, check which secrets still exist in Credential Manager.
function withSecretFlags(p) {
  return {
    ...p,
    hasToken: !!secrets.getSecret(secrets.projectKey(p.id, 'token')),
    hasZipPassword: !!secrets.getSecret(secrets.projectKey(p.id, 'zipPassword')),
  };
}

async function readJsonFile(title) {
  const result = await dialog.showOpenDialog(mainWindow(), {
    title,
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  try {
    return JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'));
  } catch (err) {
    throw new Error('The selected file is not valid JSON.');
  }
}

async function writeJsonFile(title, defaultName, data) {
  const result = await dialog.showSaveDialog(mainWindow(), {
    title,
    defaultPath: defaultName,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf8');
  return result.filePath;
}

function register() {
  // ---------- general ----------
  handle('app:getState', () => ({
    settings: store.getSettings(),
    projects: store.getProjects(),
    history: store.getHistory(),
    run: runner.getState(),
    secretBackend: secrets.backendName(),
  }));

  handle('dialog:selectFolder', async (title, defaultPath) => {
    const result = await dialog.showOpenDialog(mainWindow(), {
      title: typeof title === 'string' ? title : 'Select folder',
      defaultPath: typeof defaultPath === 'string' && defaultPath ? defaultPath : undefined,
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });

  // ---------- projects ----------
  handle('projects:save', (payload) => {
    const input = validate.project(payload && payload.project);
    const tokenValue = validate.secret(payload && payload.token, 'Token');
    const zipValue = validate.secret(payload && payload.zipPassword, 'ZIP password');

    const existing = input.id ? store.getProject(input.id) : null;
    if (input.id && !existing) throw new Error('Project not found.');
    if (existing && isRunning(existing.id)) throw new Error('This project is running. Wait for it to finish before editing.');

    const id = existing ? existing.id : crypto.randomUUID();
    const project = {
      ...input,
      id,
      lastRun: existing ? existing.lastRun : null,
      hasToken: applySecret(secrets.projectKey(id, 'token'), tokenValue, existing ? existing.hasToken : false),
      hasZipPassword: applySecret(secrets.projectKey(id, 'zipPassword'), zipValue, existing ? existing.hasZipPassword : false),
    };
    return store.saveProject(project);
  });

  // Add many projects at once (Bulk Add table).
  // Each row: { name, sourcePath, destPath, token, commitMessage }.
  // Everything else comes from the default settings, and ZIP is always on.
  handle('projects:bulkAdd', (rows) => {
    if (!Array.isArray(rows) || rows.length === 0) throw new Error('Add at least one row.');
    if (rows.length > 500) throw new Error('Too many rows (max 500 at once).');
    const d = store.getSettings().defaults;

    // Check every row first, so nothing is saved if one row is wrong.
    const prepared = rows.map((row, i) => {
      try {
        const input = validate.project({
          name: row.name,
          sourcePath: row.sourcePath,
          destPath: row.destPath,
          enabled: true,
          commitMessage: row.commitMessage || d.commitMessage,
          branch: d.branch,
          copy: d.copy,
          env: d.env,
          zip: { ...d.zip, enabled: true, fileName: d.zipFileName || '.env.zip' },
          git: d.git,
          inherit: {},
        });
        if (!input.sourcePath || !input.destPath) throw new Error('Source and destination folders are required.');
        if (input.sourcePath.toLowerCase() === input.destPath.toLowerCase()) throw new Error('Source and destination must be different.');
        const token = validate.secret(row.token, 'Token');
        return { input, token };
      } catch (err) {
        throw new Error('Row ' + (i + 1) + ': ' + err.message);
      }
    });

    const newProjects = prepared.map(({ input, token }) => {
      const id = crypto.randomUUID();
      if (token) secrets.setSecret(secrets.projectKey(id, 'token'), token);
      return { ...input, id, hasToken: !!token, hasZipPassword: false, lastRun: null };
    });
    store.setProjects([...store.getProjects(), ...newProjects]);
    return { count: newProjects.length, projects: store.getProjects() };
  });

  handle('projects:delete', (id) => {
    const project = store.getProject(id);
    if (!project) throw new Error('Project not found.');
    if (isRunning(id)) throw new Error('This project is running. Stop it first.');
    secrets.deleteSecret(secrets.projectKey(id, 'token'));
    secrets.deleteSecret(secrets.projectKey(id, 'zipPassword'));
    store.deleteProject(id);
    return store.getProjects();
  });

  handle('projects:duplicate', (id) => {
    const project = store.getProject(id);
    if (!project) throw new Error('Project not found.');
    const newId = crypto.randomUUID();
    const token = project.hasToken ? secrets.getSecret(secrets.projectKey(id, 'token')) : '';
    const zipPassword = project.hasZipPassword ? secrets.getSecret(secrets.projectKey(id, 'zipPassword')) : '';
    if (token) secrets.setSecret(secrets.projectKey(newId, 'token'), token);
    if (zipPassword) secrets.setSecret(secrets.projectKey(newId, 'zipPassword'), zipPassword);
    return store.saveProject({
      ...JSON.parse(JSON.stringify(project)),
      id: newId,
      name: project.name + ' (Copy)',
      hasToken: !!token,
      hasZipPassword: !!zipPassword,
      lastRun: null,
    });
  });

  handle('projects:setEnabled', (id, enabled) => {
    const project = store.getProject(id);
    if (!project) throw new Error('Project not found.');
    return store.saveProject({ ...project, enabled: !!enabled });
  });

  // Move a project up or down. The first project is "Source 1".
  handle('projects:move', (id, direction) => {
    const list = [...store.getProjects()];
    const index = list.findIndex((p) => p.id === id);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (index === -1 || target < 0 || target >= list.length) return list;
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
    store.setProjects(list);
    return store.getProjects();
  });

  // ---------- settings ----------
  handle('settings:save', (payload) => {
    const input = validate.settings(payload && payload.settings);
    const tokenValue = validate.secret(payload && payload.token, 'Global token');
    const zipValue = validate.secret(payload && payload.zipPassword, 'Global ZIP password');
    const current = store.getSettings();
    return store.saveSettings({
      ...input,
      hasGlobalToken: applySecret('global:token', tokenValue, current.hasGlobalToken),
      hasGlobalZipPassword: applySecret('global:zipPassword', zipValue, current.hasGlobalZipPassword),
    });
  });

  // ---------- execution ----------
  function enabledIds(ids) {
    return ids.filter((id) => {
      const p = store.getProject(id);
      return p && p.enabled;
    });
  }

  handle('run:start', (payload) => {
    const ids = validate.idList(payload && payload.ids);
    const allowed = enabledIds(ids);
    if (allowed.length === 0) throw new Error(ids.length ? 'The selected projects are disabled.' : 'No projects selected.');
    return runner.start(allowed, !!(payload && payload.dryRun));
  });

  handle('run:all', (payload) => {
    const ids = enabledIds(store.getProjects().map((p) => p.id));
    if (ids.length === 0) throw new Error('There are no enabled projects to run.');
    return runner.start(ids, !!(payload && payload.dryRun));
  });

  handle('run:retryFailed', () => {
    const fromSession = runner.failedProjectIds();
    const fromLastRun = store.getProjects().filter((p) => p.lastRun && p.lastRun.status === 'failed').map((p) => p.id);
    const ids = enabledIds([...new Set([...fromSession, ...fromLastRun])]);
    if (ids.length === 0) throw new Error('There are no failed projects to retry.');
    return runner.start(ids, false);
  });

  handle('run:cancel', (id) => {
    runner.cancel(typeof id === 'string' ? id : null);
    return true;
  });
  handle('run:pause', () => { runner.pause(); return true; });
  handle('run:resume', () => { runner.resume(); return true; });
  handle('run:clearLogs', () => { runner.clearLogs(); return true; });

  // ---------- history ----------
  handle('history:clear', () => {
    store.clearHistory();
    return [];
  });

  // ---------- import / export / backup ----------
  handle('config:export', () => writeJsonFile('Export configurations', 'reposync-projects.json', {
    app: 'RepoSync',
    type: 'projects',
    version: 1,
    exportedAt: new Date().toISOString(),
    note: 'Tokens and passwords are not included. They stay in Windows Credential Manager.',
    settings: exportableSettings(store.getSettings()),
    projects: store.getProjects().map(exportableProject),
  }));

  handle('config:import', async () => {
    const data = await readJsonFile('Import configurations');
    if (!data) return null;
    if (data.app !== 'RepoSync' || !Array.isArray(data.projects)) throw new Error('This is not a RepoSync export file.');
    const imported = data.projects.map((raw) => {
      const clean = validate.project({ ...raw, id: '' });
      return { ...clean, id: crypto.randomUUID(), hasToken: false, hasZipPassword: false, lastRun: null };
    });
    store.setProjects([...store.getProjects(), ...imported]);
    return { count: imported.length, projects: store.getProjects() };
  });

  handle('backup:create', () => writeJsonFile('Create backup', 'reposync-backup-' + new Date().toISOString().slice(0, 10) + '.json', {
    app: 'RepoSync',
    type: 'backup',
    version: 1,
    createdAt: new Date().toISOString(),
    note: 'Tokens and passwords are not included. They stay in Windows Credential Manager.',
    settings: exportableSettings(store.getSettings()),
    projects: store.getProjects().map((p) => ({ ...exportableProject(p), lastRun: p.lastRun })),
    history: store.getHistory(),
  }));

  handle('backup:restore', async () => {
    if (runner.getState().status.running > 0) throw new Error('Stop all running projects before restoring.');
    const data = await readJsonFile('Restore backup');
    if (!data) return null;
    if (data.app !== 'RepoSync' || data.type !== 'backup') throw new Error('This is not a RepoSync backup file.');

    const current = store.getSettings();
    const settings = data.settings ? validate.settings(data.settings) : current;
    store.saveSettings({ ...settings, hasGlobalToken: current.hasGlobalToken, hasGlobalZipPassword: current.hasGlobalZipPassword });

    const projects = (data.projects || []).map((raw) => {
      const clean = validate.project(raw);
      const id = clean.id || crypto.randomUUID();
      return withSecretFlags({ ...clean, id, lastRun: raw.lastRun || null });
    });
    store.setProjects(projects);
    store.setHistory(Array.isArray(data.history) ? data.history : []);
    return true;
  });
}

// Ask before overwriting an existing ZIP (when the project is set to "ask").
async function askOverwrite(file, projectName) {
  const result = await dialog.showMessageBox(mainWindow(), {
    type: 'question',
    buttons: ['Overwrite', 'Keep existing'],
    defaultId: 0,
    cancelId: 1,
    title: 'ZIP already exists',
    message: projectName + ': the ZIP file already exists.',
    detail: file + '\n\nDo you want to overwrite it?',
  });
  return result.response === 0;
}

module.exports = { register, askOverwrite };
