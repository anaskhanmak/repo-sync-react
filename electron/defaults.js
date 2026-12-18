// Default values for settings and new projects.
// Secrets (tokens, ZIP passwords) are NEVER stored here. They live in
// Windows Credential Manager, see secrets.js.

function defaultCopySettings() {
  return {
    excludeDirs: ['node_modules'],
    excludeFiles: [],
    threads: 8,
    retries: 2,
    waitSeconds: 2,
  };
}

function defaultEnvSettings() {
  return {
    tokenKey: 'TOKEN',
    placeholder: 'your_token_here',
    exampleUsesRealToken: true, // true = .env.example gets the same real token as .env
    createEnvIfMissing: true,
    updateExample: true,
  };
}

function defaultZipSettings() {
  return {
    enabled: true,
    fileName: '.env.zip',
    outputDir: '', // empty = destination folder
    overwrite: 'always', // 'always' | 'ask'
    encrypt: false,
    commitToGit: true, // true = .env.zip is committed and pushed (.env never is)
  };
}

function defaultGitSettings() {
  return {
    remote: 'origin',
    pushEnabled: true,
    createBranchIfMissing: true,
    pullBeforePush: false,
    setUpstream: true,
  };
}

function defaultSettings() {
  return {
    theme: 'dark',
    concurrency: 2,
    hasGlobalToken: false,
    hasGlobalZipPassword: false,
    defaults: {
      commitMessage: 'Created',
      branch: 'main',
      zipFileName: '.env.zip',
      copy: defaultCopySettings(),
      env: defaultEnvSettings(),
      zip: defaultZipSettings(),
      git: defaultGitSettings(),
    },
  };
}

function defaultInherit() {
  return {
    token: false,
    commitMessage: false,
    branch: false,
    copy: false,
    env: false,
    zip: false,
    git: false,
  };
}

// Build a brand new project using the current global defaults.
function newProject(settings) {
  const d = settings.defaults;
  return {
    id: '',
    name: '',
    sourcePath: '',
    destPath: '',
    enabled: true,
    commitMessage: d.commitMessage,
    branch: d.branch,
    hasToken: false,
    hasZipPassword: false,
    copy: { ...d.copy },
    env: { ...d.env },
    zip: { ...d.zip, fileName: d.zipFileName || '.env.zip' },
    git: { ...d.git },
    inherit: defaultInherit(),
    lastRun: null,
  };
}

module.exports = {
  defaultSettings,
  defaultInherit,
  defaultCopySettings,
  defaultEnvSettings,
  defaultZipSettings,
  defaultGitSettings,
  newProject,
};
