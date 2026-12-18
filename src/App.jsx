import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from './AppContext';
import Sidebar from './components/Sidebar';
import { Toasts, ConfirmDialog } from './components/Feedback';
import { Spinner, EmptyState } from './components/ui';
import Dashboard from './pages/Dashboard';
import Projects from './pages/Projects';
import Execution from './pages/Execution';
import History from './pages/History';
import Settings from './pages/Settings';

const PAGES = {
  dashboard: Dashboard,
  projects: Projects,
  execution: Execution,
  history: History,
  settings: Settings,
};

export default function App() {
  const { loading, loadError, page } = useApp();

  if (loading) return <Spinner text="Starting RepoSync..." />;
  if (loadError) {
    return <EmptyState icon={AlertTriangle} title="RepoSync could not start" text={loadError} />;
  }

  const Page = PAGES[page] || Dashboard;
  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-7xl px-8 py-7">
          <Page />
        </div>
      </main>
      <Toasts />
      <ConfirmDialog />
    </div>
  );
}
