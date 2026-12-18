import React from 'react';
import { FolderGit2, CheckCircle2, XCircle, Clock, Zap, Plus, Activity, ArrowRight, History as HistoryIcon } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';
import { PageHeader, StatusBadge, EmptyState, ProgressBar } from '../components/ui';
import { formatDate, duration } from '../utils';

function StatCard({ label, value, icon: Icon, color }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <span className={'flex h-9 w-9 items-center justify-center rounded-lg ' + color}>
          <Icon size={18} />
        </span>
      </div>
      <div className="mt-3 text-3xl font-semibold tracking-tight">{value}</div>
    </div>
  );
}

export default function Dashboard() {
  const { projects, history, runs, runStatus, navigate, action, toast } = useApp();

  const completed = projects.filter((p) => p.lastRun && (p.lastRun.status === 'success' || p.lastRun.status === 'warning')).length;
  const failed = projects.filter((p) => p.lastRun && p.lastRun.status === 'failed').length;
  const pending = projects.length - completed - failed;
  const recent = history.slice(0, 6);
  const activeRuns = Object.values(runs).filter((r) => r.status === 'running' || r.status === 'queued');

  async function runAll() {
    const result = await action(() => api.runAll(false));
    if (result) {
      toast('Started ' + result.started.length + ' project(s)', 'info');
      navigate('execution');
    }
  }

  return (
    <div>
      <PageHeader title="Dashboard" description="Overview of your sync projects and recent runs.">
        <button type="button" className="btn-secondary" onClick={() => navigate('projects', { openNew: true })}>
          <Plus size={16} /> Add New Project
        </button>
        <button type="button" className="btn-primary" onClick={runAll} disabled={projects.length === 0}>
          <Zap size={16} /> Quick Run All
        </button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total Projects" value={projects.length} icon={FolderGit2} color="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400" />
        <StatCard label="Completed" value={completed} icon={CheckCircle2} color="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400" />
        <StatCard label="Failed" value={failed} icon={XCircle} color="bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400" />
        <StatCard label="Pending" value={pending} icon={Clock} color="bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="card xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="font-semibold">Recently Executed</h2>
            <button type="button" className="btn-ghost text-xs" onClick={() => navigate('history')}>View all <ArrowRight size={14} /></button>
          </div>
          {recent.length === 0 ? (
            <EmptyState icon={HistoryIcon} title="No runs yet" text="Run a project and its results will show up here." />
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr><th className="th">Project</th><th className="th">Status</th><th className="th">When</th><th className="th">Duration</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recent.map((h) => (
                  <tr key={h.id}>
                    <td className="td font-medium">{h.projectName}</td>
                    <td className="td"><StatusBadge status={h.status} /></td>
                    <td className="td text-slate-500">{formatDate(h.finishedAt)}</td>
                    <td className="td text-slate-500">{duration(h.startedAt, h.finishedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="font-semibold">Running Now</h2>
            {runStatus.paused && <StatusBadge status="warning" label="Paused" />}
          </div>
          {activeRuns.length === 0 ? (
            <EmptyState icon={Activity} title="Nothing running" text="Start a run from here or the Execution Center." />
          ) : (
            <div className="space-y-4 p-5">
              {activeRuns.map((r) => (
                <div key={r.projectId}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="font-medium">{r.name}{r.dryRun ? ' (dry run)' : ''}</span>
                    <span className="text-slate-500">{r.progress}%</span>
                  </div>
                  <ProgressBar value={r.progress} status={r.status} />
                </div>
              ))}
              <button type="button" className="btn-secondary w-full" onClick={() => navigate('execution')}>Open Execution Center</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
