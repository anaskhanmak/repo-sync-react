import React from 'react';
import { LayoutDashboard, FolderGit2, PlayCircle, History, Settings, RefreshCw, Sun, Moon } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';

const ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'projects', label: 'Projects', icon: FolderGit2 },
  { key: 'execution', label: 'Execution Center', icon: PlayCircle },
  { key: 'history', label: 'Execution History', icon: History },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function Sidebar() {
  const { page, navigate, runStatus, settings, setSettings, action } = useApp();
  const busy = runStatus.running + runStatus.queued;
  const dark = settings && settings.theme !== 'light';

  async function toggleTheme() {
    const next = { ...settings, theme: dark ? 'light' : 'dark' };
    setSettings(next);
    const saved = await action(() => api.saveSettings(next));
    if (saved) setSettings(saved);
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow">
          <RefreshCw size={18} />
        </div>
        <div>
          <div className="font-semibold leading-tight">RepoSync</div>
          <div className="text-xs text-slate-500">Sync · Secure · Ship</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = page === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigate(item.key)}
              className={'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ' +
                (active
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-200')}
            >
              <Icon size={18} />
              <span className="flex-1 text-left">{item.label}</span>
              {item.key === 'execution' && busy > 0 && (
                <span className="rounded-full bg-sky-500 px-1.5 text-[10px] font-semibold text-white">{busy}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <button type="button" onClick={toggleTheme} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900">
          {dark ? <Sun size={18} /> : <Moon size={18} />}
          {dark ? 'Light mode' : 'Dark mode'}
        </button>
      </div>
    </aside>
  );
}
