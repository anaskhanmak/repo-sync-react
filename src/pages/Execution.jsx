import React, { useEffect, useRef, useState } from 'react';
import {
  PlayCircle, Play, Eye, Pause, Square, RotateCcw, Trash2, X, Terminal, FolderGit2, ListChecks,
} from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';
import { PageHeader, StatusBadge, StatusIcon, ProgressBar, EmptyState } from '../components/ui';
import { formatTime } from '../utils';

const LEVEL_COLORS = {
  info: 'text-slate-300',
  success: 'text-emerald-400',
  warning: 'text-amber-400',
  error: 'text-red-400',
};

function StepList({ run, steps }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
      {steps.map((s) => {
        const info = run ? run.steps[s.key] : { status: 'pending', message: '' };
        return (
          <div key={s.key} className="flex min-w-0 items-center gap-1.5 text-xs" title={info.message || s.label}>
            <StatusIcon status={info.status} size={13} />
            <span className={'truncate ' + (info.status === 'pending' ? 'text-slate-400' : '')}>{s.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function Execution() {
  const { projects, runs, logs, setLogs, runStatus, steps, action, toast, confirm } = useApp();
  const [selected, setSelected] = useState([]);
  const [logFilter, setLogFilter] = useState('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const logRef = useRef(null);

  const enabledProjects = projects.filter((p) => p.enabled);
  const runList = Object.values(runs);
  const busy = runStatus.running + runStatus.queued > 0;
  const finished = runList.filter((r) => !['running', 'queued'].includes(r.status)).length;
  const overall = runList.length ? Math.round(runList.reduce((sum, r) => sum + (r.status === 'failed' || r.status === 'cancelled' ? 100 : r.progress), 0) / runList.length) : 0;
  const hasFailed = runList.some((r) => r.status === 'failed') || projects.some((p) => p.lastRun && p.lastRun.status === 'failed');

  const visibleLogs = logFilter === 'all' ? logs : logs.filter((l) => l.projectId === logFilter);

  useEffect(() => {
    if (autoScroll && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [visibleLogs.length, autoScroll]);

  function toggleSelect(id) {
    setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  }

  function toggleAll() {
    setSelected(selected.length === enabledProjects.length ? [] : enabledProjects.map((p) => p.id));
  }

  function reportStart(result, dryRun) {
    if (!result) return;
    if (result.started.length) toast((dryRun ? 'Dry run started for ' : 'Started ') + result.started.length + ' project(s)', 'info');
    if (result.skipped.length) toast('Already running: ' + result.skipped.join(', '), 'warning');
  }

  async function runAll() {
    reportStart(await action(() => api.runAll(false)), false);
  }

  async function runSelected(dryRun) {
    if (selected.length === 0) {
      toast('Select at least one project first.', 'warning');
      return;
    }
    reportStart(await action(() => api.runProjects(selected, dryRun)), dryRun);
  }

  async function retryFailed() {
    reportStart(await action(() => api.retryFailed()), false);
  }

  async function stopAll() {
    const ok = await confirm({
      title: 'Stop all runs?',
      message: 'Queued projects are removed. Robocopy is stopped right away; a running Git command is allowed to finish so the repository stays safe.',
      confirmText: 'Stop',
      danger: true,
    });
    if (ok) await action(() => api.cancel(null), 'Stop requested');
  }

  async function clearLogs() {
    await action(() => api.clearLogs());
    setLogs([]);
  }

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col">
      <PageHeader title="Execution Center" description="Run projects, watch progress, and follow live logs.">
        <button type="button" className="btn-primary" onClick={runAll} disabled={enabledProjects.length === 0}><PlayCircle size={16} /> Run All</button>
        <button type="button" className="btn-secondary" onClick={() => runSelected(false)}><Play size={16} /> Run Selected</button>
        <button type="button" className="btn-secondary" onClick={() => runSelected(true)}><Eye size={16} /> Dry Run</button>
        {runStatus.paused ? (
          <button type="button" className="btn-secondary" onClick={() => action(() => api.resume(), 'Resumed')}><Play size={16} /> Resume</button>
        ) : (
          <button type="button" className="btn-secondary" onClick={() => action(() => api.pause(), 'Paused - running projects stop after their current step')} disabled={!busy}><Pause size={16} /> Pause</button>
        )}
        <button type="button" className="btn-secondary" onClick={stopAll} disabled={!busy}><Square size={16} /> Stop</button>
        <button type="button" className="btn-secondary" onClick={retryFailed} disabled={!hasFailed}><RotateCcw size={16} /> Retry Failed</button>
      </PageHeader>

      {/* Overall progress */}
      <div className="card mb-4 p-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <div className="flex items-center gap-3">
            <span className="font-medium">Overall Progress</span>
            {runStatus.paused && <StatusBadge status="warning" label="Paused" />}
            {busy && !runStatus.paused && <StatusBadge status="running" />}
          </div>
          <span className="text-slate-500">
            {finished}/{runList.length} finished · {runStatus.running} running · {runStatus.queued} queued · {overall}%
          </span>
        </div>
        <ProgressBar value={overall} />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-5">
        {/* Projects */}
        <div className="card flex min-h-0 flex-col xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={enabledProjects.length > 0 && selected.length === enabledProjects.length} onChange={toggleAll} />
              Projects ({enabledProjects.length})
            </label>
            <span className="text-xs text-slate-500">{selected.length} selected</span>
          </div>
          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {enabledProjects.length === 0 ? (
              <EmptyState icon={FolderGit2} title="No enabled projects" text="Add or enable projects on the Projects page." />
            ) : enabledProjects.map((p) => {
              const run = runs[p.id];
              const active = run && (run.status === 'running' || run.status === 'queued');
              return (
                <div key={p.id} className={'px-4 py-3 ' + (logFilter === p.id ? 'bg-indigo-50/60 dark:bg-indigo-500/5' : '')}>
                  <div className="flex items-center gap-3">
                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={selected.includes(p.id)} onChange={() => toggleSelect(p.id)} />
                    <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:text-indigo-600" onClick={() => setLogFilter(logFilter === p.id ? 'all' : p.id)} title="Show only this project's logs">
                      {p.name}{run && run.dryRun ? ' · dry run' : ''}
                    </button>
                    {run ? <StatusBadge status={run.status} /> : <StatusBadge status="pending" label="Idle" />}
                    {active && (
                      <button type="button" className="icon-btn h-7 w-7" title="Cancel this project" onClick={() => action(() => api.cancel(p.id), 'Cancel requested')}><X size={14} /></button>
                    )}
                  </div>
                  {run && (
                    <div className="mt-2 pl-7">
                      <div className="flex items-center gap-3">
                        <ProgressBar value={run.progress} status={run.status} />
                        <span className="w-9 text-right text-xs text-slate-500">{run.progress}%</span>
                      </div>
                      <StepList run={run} steps={steps} />
                      {run.error && <p className="mt-2 rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-400">{run.error}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Logs */}
        <div className="card flex min-h-0 flex-col overflow-hidden xl:col-span-3">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-medium"><Terminal size={16} /> Execution Logs</div>
            <div className="flex items-center gap-2">
              <select className="input w-48 py-1.5 text-xs" value={logFilter} onChange={(e) => setLogFilter(e.target.value)}>
                <option value="all">All projects</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-slate-500">
                <input type="checkbox" className="accent-indigo-600" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} /> Auto-scroll
              </label>
              <button type="button" className="icon-btn" title="Clear logs" onClick={clearLogs}><Trash2 size={15} /></button>
            </div>
          </div>
          <div ref={logRef} className="min-h-[300px] flex-1 overflow-y-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed">
            {visibleLogs.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-slate-500">
                <ListChecks size={22} className="mb-2" />
                Logs will appear here when a run starts.
              </div>
            ) : visibleLogs.map((l, i) => (
              <div key={i} className="flex gap-3 whitespace-pre-wrap break-all">
                <span className="shrink-0 text-slate-600">{formatTime(l.time)}</span>
                {logFilter === 'all' && <span className="w-32 shrink-0 truncate text-indigo-400">{l.name}</span>}
                <span className={LEVEL_COLORS[l.level] || 'text-slate-300'}>{l.message}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
