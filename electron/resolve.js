// Works out the final settings for a project before it runs.
//
// Order for each value:
//   1. "Same as Source 1" (if enabled for that setting and this isn't Project 1)
//   2. The project's own value
//   3. The global default from Settings
//
// Source and destination paths are never inherited.

const store = require('./store');
const secrets = require('./secrets');

function resolveProject(projectId) {
  const projects = store.getProjects();
  const settings = store.getSettings();
  const project = projects.find((p) => p.id === projectId);
  if (!project) throw new Error('Project not found');

  const first = projects[0];
  const isFirst = first.id === project.id;
  const inherit = project.inherit || {};

  // Pick the project that a setting comes from.
  function from(key) {
    return !isFirst && inherit[key] ? first : project;
  }

  const tokenOwner = from('token');
  let token = tokenOwner.hasToken ? secrets.getSecret(secrets.projectKey(tokenOwner.id, 'token')) : '';
  if (!token && settings.hasGlobalToken) token = secrets.getSecret('global:token');

  const zipOwner = from('zip');
  const zip = { ...zipOwner.zip };
  let zipPassword = '';
  if (zip.encrypt) {
    if (zipOwner.hasZipPassword) zipPassword = secrets.getSecret(secrets.projectKey(zipOwner.id, 'zipPassword'));
    if (!zipPassword && settings.hasGlobalZipPassword) zipPassword = secrets.getSecret('global:zipPassword');
  }
  if (!zip.fileName) zip.fileName = settings.defaults.zipFileName || '.env.zip';

  return {
    id: project.id,
    name: project.name,
    sourcePath: project.sourcePath,
    destPath: project.destPath,
    commitMessage: from('commitMessage').commitMessage || settings.defaults.commitMessage,
    branch: from('branch').branch || settings.defaults.branch,
    copy: { ...from('copy').copy },
    env: { ...from('env').env },
    zip,
    git: { ...from('git').git },
    token,
    zipPassword,
    inheritedFrom: isFirst ? null : first.name,
  };
}

module.exports = { resolveProject };
