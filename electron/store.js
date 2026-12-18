// Local persistence: config.json (settings + projects) and history.json.
// Files are stored in Electron's userData folder (%APPDATA%\RepoSync).
// No secrets are ever written to these files.

const fs = require('fs');
const path = require('path');
const { defaultSettings, defaultInherit, defaultCopySettings, defaultEnvSettings,
  defaultZipSettings, defaultGitSettings } = require('./defaults');

const MAX_HISTORY = 1000;

let dataDir = '';
let config = { settings: defaultSettings(), projects: [] };
let history = [];

function init(dir) {
  dataDir = dir;
  fs.mkdirSync(dataDir, { recursive: true });
  config = readJson('config.json', { settings: defaultSettings(), projects: [] });
  config.settings = fixSettings(config.settings);
  config.projects = (config.projects || []).map(fixProject);
  history = readJson('history.json', []);
  if (!Array.isArray(history)) history = [];
}

function readJson(fileName, fallback) {
  const file = path.join(dataDir, fileName);
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    // Keep a copy of the broken file so the user doesn't lose it.
    try { fs.copyFileSync(file, file + '.broken-' + Date.now()); } catch (e) { /* ignore */ }
    return fallback;
  }
}

// Write to a temp file first, then rename, so a crash never leaves a half-written file.
function writeJson(fileName, data) {
  const file = path.join(dataDir, fileName);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

// Fill in any missing fields (for configs saved by older versions or imported files).
function fixSettings(s) {
  const d = defaultSettings();
  s = s || {};
  const defaults = s.defaults || {};
  return {
    ...d,
    ...s,
    defaults: {
      ...d.defaults,
      ...defaults,
      copy: { ...defaultCopySettings(), ...(defaults.copy || {}) },
      env: { ...defaultEnvSettings(), ...(defaults.env || {}) },
      zip: { ...defaultZipSettings(), ...(defaults.zip || {}) },
      git: { ...defaultGitSettings(), ...(defaults.git || {}) },
    },
  };
}

function fixProject(p) {
  return {
    id: p.id,
    name: p.name || 'Untitled project',
    sourcePath: p.sourcePath || '',
    destPath: p.destPath || '',
    enabled: p.enabled !== false,
    commitMessage: p.commitMessage || '',
    branch: p.branch || '',
    hasToken: !!p.hasToken,
    hasZipPassword: !!p.hasZipPassword,
    copy: { ...defaultCopySettings(), ...(p.copy || {}) },
    env: { ...defaultEnvSettings(), ...(p.env || {}) },
    zip: { ...defaultZipSettings(), ...(p.zip || {}) },
    git: { ...defaultGitSettings(), ...(p.git || {}) },
    inherit: { ...defaultInherit(), ...(p.inherit || {}) },
    lastRun: p.lastRun || null,
  };
}

function getSettings() { return config.settings; }
function getProjects() { return config.projects; }
function getProject(id) { return config.projects.find((p) => p.id === id) || null; }

function saveSettings(settings) {
  config.settings = fixSettings(settings);
  writeJson('config.json', config);
  return config.settings;
}

function saveProject(project) {
  const fixed = fixProject(project);
  const index = config.projects.findIndex((p) => p.id === fixed.id);
  if (index === -1) config.projects.push(fixed);
  else config.projects[index] = fixed;
  writeJson('config.json', config);
  return fixed;
}

function deleteProject(id) {
  config.projects = config.projects.filter((p) => p.id !== id);
  writeJson('config.json', config);
}

function setProjects(projects) {
  config.projects = projects.map(fixProject);
  writeJson('config.json', config);
}

function setLastRun(id, lastRun) {
  const p = getProject(id);
  if (!p) return;
  p.lastRun = lastRun;
  writeJson('config.json', config);
}

function getHistory() { return history; }

function addHistory(entry) {
  history.unshift(entry);
  if (history.length > MAX_HISTORY) history = history.slice(0, MAX_HISTORY);
  writeJson('history.json', history);
}

function setHistory(list) {
  history = Array.isArray(list) ? list.slice(0, MAX_HISTORY) : [];
  writeJson('history.json', history);
}

function clearHistory() {
  history = [];
  writeJson('history.json', history);
}

module.exports = {
  init,
  fixProject,
  fixSettings,
  getSettings,
  getProjects,
  getProject,
  saveSettings,
  saveProject,
  deleteProject,
  setProjects,
  setLastRun,
  getHistory,
  addHistory,
  setHistory,
  clearHistory,
};
