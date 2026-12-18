// Execution engine: queue, controlled concurrency, pause/resume, cancel, history.

const crypto = require('crypto');
const store = require('./store');
const { resolveProject } = require('./resolve');
const { maskText } = require('./exec');
const { validateFolders } = require('./steps/folders');
const { copyFiles } = require('./steps/copy');
const { updateEnvFiles } = require('./steps/env');
const { generateZip } = require('./steps/zip');
const { validateGit, gitAdd, gitCommit, gitPush } = require('./steps/git');

// "weight" controls how much of the project progress bar each step uses.
const STEPS = [
  { key: 'folders', label: 'Folder Validation', weight: 1, run: validateFolders },
  { key: 'gitValidate', label: 'Git Validation', weight: 1, run: validateGit },
  { key: 'copy', label: 'File Copying', weight: 5, run: copyFiles },
  { key: 'token', label: 'TOKEN Replacement', weight: 1, run: updateEnvFiles },
  { key: 'zip', label: 'ZIP Generation', weight: 1, run: generateZip },
  { key: 'gitAdd', label: 'Git Add', weight: 1, run: gitAdd },
  { key: 'gitCommit', label: 'Git Commit', weight: 1, run: gitCommit },
  { key: 'gitPush', label: 'Git Push', weight: 2, run: gitPush },
];
const TOTAL_WEIGHT = STEPS.reduce((sum, s) => sum + s.weight, 0);
const MAX_LOGS = 3000;

let emit = () => {};
let askOverwrite = async () => true;

const queue = [];          // jobs waiting to start
const active = new Map();  // projectId -> running job
const runs = {};           // projectId -> latest run state (shown in the UI)
let logs = [];
let paused = false;

function init(options) {
  emit = options.emit;
  askOverwrite = options.askOverwrite;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function status() {
  return { paused, queued: queue.length, running: active.size };
}

function getState() {
  return { runs, logs, status: status(), steps: STEPS.map((s) => ({ key: s.key, label: s.label })) };
}

function emitRun(id) {
  emit('run:update', runs[id]);
  emit('run:status', status());
}

function newRunState(project, dryRun) {
  const steps = {};
  STEPS.forEach((s) => { steps[s.key] = { status: 'pending', message: '' }; });
  return {
    projectId: project.id,
    name: project.name,
    dryRun,
    status: 'queued',
    progress: 0,
    currentStep: '',
    steps,
    startedAt: null,
    finishedAt: null,
    error: '',
  };
}

// ---------------- public controls ----------------

function start(ids, dryRun) {
  const started = [];
  const skipped = [];
  ids.forEach((id) => {
    const project = store.getProject(id);
    if (!project) return;
    // Prevent the same project from running twice at once.
    if (active.has(id) || queue.some((job) => job.id === id)) {
      skipped.push(project.name);
      return;
    }
    queue.push({ id, dryRun: !!dryRun, cancelled: false, killed: false, child: null, currentStep: '' });
    runs[id] = newRunState(project, !!dryRun);
    emitRun(id);
    started.push(project.name);
  });
  pump();
  return { started, skipped };
}

function pump() {
  if (paused) return;
  const limit = Math.max(1, Number(store.getSettings().concurrency) || 1);
  while (active.size < limit && queue.length > 0) {
    const job = queue.shift();
    active.set(job.id, job);
    runJob(job).finally(() => {
      active.delete(job.id);
      emit('run:status', status());
      pump();
    });
  }
  emit('run:status', status());
}

function cancel(id) {
  const targets = id ? [id] : [...queue.map((j) => j.id), ...active.keys()];
  targets.forEach((projectId) => {
    const index = queue.findIndex((j) => j.id === projectId);
    if (index !== -1) {
      queue.splice(index, 1);
      if (runs[projectId]) {
        runs[projectId].status = 'cancelled';
        runs[projectId].finishedAt = new Date().toISOString();
        emitRun(projectId);
      }
    }
    const job = active.get(projectId);
    if (job) {
      job.cancelled = true;
      // Robocopy can be stopped safely mid-way. Git commands are left to finish.
      if (job.currentStep === 'copy' && job.child) {
        job.killed = true;
        try { job.child.kill(); } catch (err) { /* already gone */ }
      }
    }
  });
  emit('run:status', status());
}

function pause() {
  paused = true;
  emit('run:status', status());
}

function resume() {
  paused = false;
  pump();
}

function failedProjectIds() {
  return Object.values(runs).filter((r) => r.status === 'failed').map((r) => r.projectId);
}

function clearLogs() {
  logs = [];
}

// ---------------- running one project ----------------

async function runJob(job) {
  const run = runs[job.id];
  run.status = 'running';
  run.startedAt = new Date().toISOString();
  emitRun(job.id);

  let secrets = [];
  let doneWeight = 0;

  function log(level, message) {
    const entry = {
      time: new Date().toISOString(),
      projectId: job.id,
      name: run.name,
      level,
      message: maskText(message, secrets),
    };
    logs.push(entry);
    if (logs.length > MAX_LOGS) logs = logs.slice(-MAX_LOGS);
    emit('run:log', entry);
  }

  let lastProgressSent = 0;
  function setProgress(stepPercent) {
    const step = STEPS.find((s) => s.key === job.currentStep);
    const weight = step ? step.weight : 0;
    run.progress = Math.round(((doneWeight + (weight * stepPercent) / 100) / TOTAL_WEIGHT) * 100);
    const now = Date.now();
    if (now - lastProgressSent > 200) {
      lastProgressSent = now;
      emitRun(job.id);
    }
  }

  log('info', (job.dryRun ? 'Dry run started' : 'Run started') + ' for "' + run.name + '"');

  let p;
  try {
    p = resolveProject(job.id);
    secrets = [p.token, p.zipPassword].filter(Boolean);
    if (p.inheritedFrom) log('info', 'Inheriting selected settings from Source 1 ("' + p.inheritedFrom + '")');
  } catch (err) {
    run.status = 'failed';
    run.error = err.message;
    finish(job, run, log);
    return;
  }

  const ctx = {
    p,
    job,
    dryRun: job.dryRun,
    state: {},
    log,
    setProgress,
    askOverwrite: (file) => askOverwrite(file, run.name),
  };

  let failed = false;
  let warned = false;

  for (const step of STEPS) {
    while (paused && !job.cancelled) await sleep(300);

    if (job.cancelled || failed) {
      run.steps[step.key] = { status: 'skipped', message: job.cancelled ? 'Cancelled' : 'Skipped after failure' };
      continue;
    }

    job.currentStep = step.key;
    run.currentStep = step.key;
    run.steps[step.key] = { status: 'running', message: '' };
    emitRun(job.id);
    log('info', '--- ' + step.label + ' ---');

    try {
      const result = await step.run(ctx);
      run.steps[step.key] = { status: result.status, message: maskText(result.message, secrets) };
      if (result.status === 'warning') warned = true;
      log(result.status === 'warning' ? 'warning' : 'success', step.label + ': ' + result.message);
    } catch (err) {
      if (err.cancelled || job.cancelled) {
        run.steps[step.key] = { status: 'skipped', message: 'Cancelled' };
        log('warning', step.label + ' cancelled');
        job.cancelled = true;
      } else {
        failed = true;
        run.error = maskText(err.message, secrets);
        run.steps[step.key] = { status: 'failed', message: run.error };
        log('error', step.label + ' failed: ' + run.error);
      }
    }

    doneWeight += step.weight;
    run.progress = Math.round((doneWeight / TOTAL_WEIGHT) * 100);
    emitRun(job.id);
  }

  job.currentStep = '';
  run.currentStep = '';
  if (job.cancelled) run.status = 'cancelled';
  else if (failed) run.status = 'failed';
  else if (warned) run.status = 'warning';
  else run.status = 'success';

  finish(job, run, log);
}

function finish(job, run, log) {
  run.finishedAt = new Date().toISOString();
  if (run.status !== 'failed') run.progress = 100;
  log(run.status === 'failed' ? 'error' : run.status === 'success' ? 'success' : 'warning',
    (job.dryRun ? 'Dry run ' : 'Run ') + run.status.toUpperCase() + ' for "' + run.name + '"');
  emitRun(job.id);

  if (job.dryRun) return; // Dry runs don't change history or project status.

  // Stored without any secret values.
  store.addHistory({
    id: crypto.randomUUID(),
    projectId: run.projectId,
    projectName: run.name,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    status: run.status,
    folderStatus: run.steps.folders.status,
    gitValidateStatus: run.steps.gitValidate.status,
    copyStatus: run.steps.copy.status,
    tokenStatus: run.steps.token.status,
    zipStatus: run.steps.zip.status,
    commitStatus: run.steps.gitCommit.status,
    pushStatus: run.steps.gitPush.status,
    stepMessages: Object.fromEntries(Object.entries(run.steps).map(([k, v]) => [k, v.message])),
    error: run.error,
  });
  store.setLastRun(run.projectId, { status: run.status, at: run.finishedAt });
  emit('history:updated', store.getHistory());
  emit('projects:updated', store.getProjects());
}

module.exports = { init, start, cancel, pause, resume, getState, failedProjectIds, clearLogs, STEPS };
