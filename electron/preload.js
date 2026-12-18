// Preload script: exposes a small, fixed API to the React UI.
// No Node.js, file system, or shell access is exposed.

const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result || !result.ok) throw new Error((result && result.error) || 'Unknown error');
  return result.data;
}

function listen(channel) {
  return (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };
}

contextBridge.exposeInMainWorld('repoSync', {
  getState: () => call('app:getState'),
  selectFolder: (title, defaultPath) => call('dialog:selectFolder', title, defaultPath),

  saveProject: (project, token, zipPassword) => call('projects:save', { project, token, zipPassword }),
  bulkAddProjects: (rows) => call('projects:bulkAdd', rows),
  deleteProject: (id) => call('projects:delete', id),
  duplicateProject: (id) => call('projects:duplicate', id),
  setProjectEnabled: (id, enabled) => call('projects:setEnabled', id, enabled),
  moveProject: (id, direction) => call('projects:move', id, direction),

  saveSettings: (settings, token, zipPassword) => call('settings:save', { settings, token, zipPassword }),

  runProjects: (ids, dryRun) => call('run:start', { ids, dryRun }),
  runAll: (dryRun) => call('run:all', { dryRun }),
  retryFailed: () => call('run:retryFailed'),
  cancel: (id) => call('run:cancel', id),
  pause: () => call('run:pause'),
  resume: () => call('run:resume'),
  clearLogs: () => call('run:clearLogs'),

  clearHistory: () => call('history:clear'),

  exportConfig: () => call('config:export'),
  importConfig: () => call('config:import'),
  createBackup: () => call('backup:create'),
  restoreBackup: () => call('backup:restore'),

  onRunUpdate: listen('run:update'),
  onRunLog: listen('run:log'),
  onRunStatus: listen('run:status'),
  onHistoryUpdated: listen('history:updated'),
  onProjectsUpdated: listen('projects:updated'),
});
