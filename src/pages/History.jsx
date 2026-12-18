import React, { useState } from 'react';
import { History as HistoryIcon, RotateCcw, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';
import { PageHeader, StatusBadge, StatusIcon, EmptyState } from '../components/ui';
import { formatDate, duration } from '../utils';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'success', label: 'Successful' },
  { key: 'failed', label: 'Failed' },
];

const STEP_LABELS = {
  folders: 'Folder Validation',
  gitValidate: 'Git Validation',
  copy: 'File Copying',
  token: 'TOKEN Replacement',
  zip: 'ZIP Generation',
  gitAdd: 'Git Add',
  gitCommit: 'Git Commit',
  gitPush: 'Git Push',
};

function matches(entry, filter) {
  if (filter === 'success') return entry.status === 'success' || entry.status === 'warning';
  if (filter === 'failed') return entry.status === 'failed' || entry.status === 'cancelled';
  return true;
}

export default function History() {
  const { history, setHistory, projects, action, confirm, toast, navigate } = useApp();
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);

  const list = history.filter((h) => matches(h, filter));

  async function retry(entry) {
    const project = projects.find((p) => p.id === entry.projectId);
    if (!project) {
      toast('This project no longer exists.', 'error');
      return;
    }
    const result = await action(() => api.runProjects([project.id], false));
    if (result) {
      toast('Retrying ' + project.name, 'info');
      navigate('execution');
    }
  }

  async function clear() {
    const ok = await confirm({ title: 'Clear execution history?', message: 'All history entries will be deleted. This cannot be undone.', confirmText: 'Clear history', danger: true });
    if (!ok) return;
    const result = await action(() => api.clearHistory(), 'History cleared');
    if (result) setHistory(result);
  }

  return (
    <div>
      <PageHeader title="Execution History" description="Past runs. Tokens and passwords are never stored here.">
        <div className="flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={'rounded-md px-3 py-1.5 text-sm ' + (filter === f.key ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn-secondary" onClick={clear} disabled={history.length === 0}><Trash2 size={16} /> Clear History</button>
      </PageHeader>

      <div className="card overflow-hidden">
        {list.length === 0 ? (
          <EmptyState icon={HistoryIcon} title={history.length ? 'No matching runs' : 'No history yet'} text="Completed runs (not dry runs) are recorded here." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60">
              <tr>
                <th className="th w-8" />
                <th className="th">Project</th>
                <th className="th">Date &amp; Time</th>
                <th className="th">Status</th>
                <th className="th">Copy</th>
                <th className="th">Token</th>
                <th className="th">ZIP</th>
                <th className="th">Commit</th>
                <th className="th">Push</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((h) => (
                <React.Fragment key={h.id}>
                  <tr className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/50" onClick={() => setOpen(open === h.id ? null : h.id)}>
                    <td className="td text-slate-400">{open === h.id ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                    <td className="td font-medium">{h.projectName}</td>
                    <td className="td text-slate-500">{formatDate(h.startedAt)}</td>
                    <td className="td"><StatusBadge status={h.status} /></td>
                    <td className="td"><StatusIcon status={h.copyStatus} /></td>
                    <td className="td"><StatusIcon status={h.tokenStatus} /></td>
                    <td className="td"><StatusIcon status={h.zipStatus} /></td>
                    <td className="td"><StatusIcon status={h.commitStatus} /></td>
                    <td className="td"><StatusIcon status={h.pushStatus} /></td>
                    <td className="td text-right">
                      {(h.status === 'failed' || h.status === 'cancelled') && (
                        <button type="button" className="btn-ghost text-xs" onClick={(e) => { e.stopPropagation(); retry(h); }}><RotateCcw size={14} /> Retry</button>
                      )}
                    </td>
                  </tr>
                  {open === h.id && (
                    <tr className="bg-slate-50/70 dark:bg-slate-900/40">
                      <td />
                      <td colSpan={9} className="px-4 pb-4 pt-1">
                        <div className="text-xs text-slate-500">Duration: {duration(h.startedAt, h.finishedAt)} · Finished {formatDate(h.finishedAt)}</div>
                        {h.error && (
                          <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">
                            <span className="font-semibold">Error: </span>{h.error}
                          </div>
                        )}
                        {h.stepMessages && (
                          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1">
                            {Object.keys(STEP_LABELS).map((key) => (
                              <div key={key} className="flex gap-2 text-xs">
                                <span className="w-36 shrink-0 text-slate-500">{STEP_LABELS[key]}</span>
                                <span>{h.stepMessages[key] || '-'}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
