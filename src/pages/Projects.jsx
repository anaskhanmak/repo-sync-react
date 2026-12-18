import React, { useEffect, useState } from 'react';
import {
  Plus, Play, Pencil, Copy, Trash2, ArrowUp, ArrowDown, FolderGit2, Search, KeyRound, Link2, Eye, ListPlus,
} from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';
import { PageHeader, StatusBadge, EmptyState, Toggle } from '../components/ui';
import ProjectForm from '../components/ProjectForm';
import BulkAdd from '../components/BulkAdd';
import { formatDate } from '../utils';

export default function Projects() {
  const { projects, setProjects, runs, pageOptions, navigate, action, confirm, toast } = useApp();
  const [editing, setEditing] = useState(null); // null = closed, {} = new, project = edit
  const [search, setSearch] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);

  // Dashboard "Add New Project" opens the form directly.
  useEffect(() => {
    if (pageOptions.openNew) setEditing({});
  }, [pageOptions]);

  const filtered = projects.filter((p) => (p.name + ' ' + p.sourcePath + ' ' + p.destPath).toLowerCase().includes(search.toLowerCase()));

  function isBusy(id) {
    const r = runs[id];
    return r && (r.status === 'running' || r.status === 'queued');
  }

  async function refresh() {
    const state = await api.getState();
    setProjects(state.projects);
  }

  async function run(project, dryRun) {
    const result = await action(() => api.runProjects([project.id], dryRun));
    if (result) {
      toast((dryRun ? 'Dry run started: ' : 'Started: ') + project.name, 'info');
      navigate('execution');
    }
  }

  async function duplicate(project) {
    const result = await action(() => api.duplicateProject(project.id), 'Project duplicated');
    if (result) await refresh();
  }

  async function remove(project) {
    const ok = await confirm({
      title: 'Delete project?',
      message: 'Delete "' + project.name + '"? Its saved token and ZIP password will also be removed from Credential Manager. No files on disk are touched.',
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    const list = await action(() => api.deleteProject(project.id), 'Project deleted');
    if (list) setProjects(list);
  }

  async function toggle(project, enabled) {
    const saved = await action(() => api.setProjectEnabled(project.id, enabled));
    if (saved) setProjects((list) => list.map((p) => (p.id === saved.id ? saved : p)));
  }

  async function move(project, direction) {
    const list = await action(() => api.moveProject(project.id, direction));
    if (list) setProjects(list);
  }

  async function onSaved() {
    setEditing(null);
    await refresh();
  }

  return (
    <div>
      <PageHeader title="Projects" description="The first project is Source 1. Other projects can inherit its settings.">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input w-60 pl-9" placeholder="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button type="button" className="btn-secondary" onClick={() => setBulkOpen(true)}><ListPlus size={16} /> Bulk Add</button>
        <button type="button" className="btn-primary" onClick={() => setEditing({})}><Plus size={16} /> Add Project</button>
      </PageHeader>

      <div className="card overflow-hidden">
        {projects.length === 0 ? (
          <EmptyState icon={FolderGit2} title="No projects yet" text="Add a project with a source folder and a destination Git repository.">
            <div className="flex gap-2">
              <button type="button" className="btn-secondary" onClick={() => setBulkOpen(true)}><ListPlus size={16} /> Bulk Add</button>
              <button type="button" className="btn-primary" onClick={() => setEditing({})}><Plus size={16} /> Add your first project</button>
            </div>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Search} title="No matches" text="No project matches your search." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60">
              <tr>
                <th className="th w-10">#</th>
                <th className="th">Project</th>
                <th className="th">Branch</th>
                <th className="th">Last Run</th>
                <th className="th">Enabled</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((p) => {
                const index = projects.findIndex((x) => x.id === p.id);
                const inheritsSomething = index > 0 && Object.values(p.inherit || {}).some(Boolean);
                const busy = isBusy(p.id);
                return (
                  <tr key={p.id} className={p.enabled ? '' : 'opacity-60'}>
                    <td className="td text-slate-400">{index + 1}</td>
                    <td className="td max-w-md">
                      <div className="flex items-center gap-2 font-medium">
                        {p.name}
                        {index === 0 && <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">Source 1</span>}
                        {inheritsSomething && <span title="Inherits settings from Source 1"><Link2 size={13} className="text-indigo-500" /></span>}
                        {(p.hasToken || (index > 0 && p.inherit.token)) && <span title="Token configured"><KeyRound size={13} className="text-emerald-500" /></span>}
                      </div>
                      <div className="mt-1 truncate font-mono text-xs text-slate-500" title={p.sourcePath}>From: {p.sourcePath || '-'}</div>
                      <div className="truncate font-mono text-xs text-slate-500" title={p.destPath}>To: {p.destPath || '-'}</div>
                    </td>
                    <td className="td font-mono text-xs">{(index > 0 && p.inherit.branch ? projects[0].branch : p.branch) || '-'}</td>
                    <td className="td">
                      {busy ? <StatusBadge status={runs[p.id].status} /> : p.lastRun ? (
                        <div>
                          <StatusBadge status={p.lastRun.status} />
                          <div className="mt-1 text-xs text-slate-500">{formatDate(p.lastRun.at)}</div>
                        </div>
                      ) : <StatusBadge status="pending" label="Never run" />}
                    </td>
                    <td className="td"><Toggle checked={p.enabled} onChange={(v) => toggle(p, v)} /></td>
                    <td className="td">
                      <div className="flex justify-end gap-0.5">
                        <button type="button" className="icon-btn text-emerald-600 dark:text-emerald-400" title="Run" onClick={() => run(p, false)} disabled={busy || !p.enabled}><Play size={16} /></button>
                        <button type="button" className="icon-btn" title="Dry run (preview)" onClick={() => run(p, true)} disabled={busy || !p.enabled}><Eye size={16} /></button>
                        <button type="button" className="icon-btn" title="Edit" onClick={() => setEditing(p)} disabled={busy}><Pencil size={16} /></button>
                        <button type="button" className="icon-btn" title="Duplicate" onClick={() => duplicate(p)}><Copy size={16} /></button>
                        <button type="button" className="icon-btn" title="Move up" onClick={() => move(p, 'up')} disabled={index === 0}><ArrowUp size={16} /></button>
                        <button type="button" className="icon-btn" title="Move down" onClick={() => move(p, 'down')} disabled={index === projects.length - 1}><ArrowDown size={16} /></button>
                        <button type="button" className="icon-btn hover:text-red-600" title="Delete" onClick={() => remove(p)} disabled={busy}><Trash2 size={16} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {bulkOpen && (
        <BulkAdd
          onClose={() => setBulkOpen(false)}
          onSaved={(list) => { setProjects(list); setBulkOpen(false); }}
        />
      )}

      {editing && (
        <ProjectForm
          project={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
