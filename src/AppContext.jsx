import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api';

const AppContext = createContext(null);

const MAX_LOGS = 3000;

export function AppProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState(null);
  const [projects, setProjects] = useState([]);
  const [history, setHistory] = useState([]);
  const [runs, setRuns] = useState({});
  const [logs, setLogs] = useState([]);
  const [runStatus, setRunStatus] = useState({ paused: false, queued: 0, running: 0 });
  const [steps, setSteps] = useState([]);
  const [secretBackend, setSecretBackend] = useState('');
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [pageOptions, setPageOptions] = useState({});
  const toastId = useRef(0);

  // ---------- toasts & confirm dialog ----------
  const toast = useCallback((message, type = 'success') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((list) => [...list, { id, message, type }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4500);
  }, []);

  const dismissToast = (id) => setToasts((list) => list.filter((t) => t.id !== id));

  // Usage: if (await confirm({ title, message, confirmText, danger: true })) { ... }
  const confirm = useCallback((options) => {
    return new Promise((resolve) => setConfirmState({ ...options, resolve }));
  }, []);

  function closeConfirm(answer) {
    if (confirmState) confirmState.resolve(answer);
    setConfirmState(null);
  }

  // Run an API call and show any error as a toast.
  const action = useCallback(async (fn, successMessage) => {
    try {
      const result = await fn();
      if (successMessage) toast(successMessage, 'success');
      return result;
    } catch (err) {
      toast(err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error');
      return undefined;
    }
  }, [toast]);

  function navigate(name, options = {}) {
    setPage(name);
    setPageOptions(options);
  }

  // ---------- initial load + live events ----------
  const reload = useCallback(async () => {
    const state = await api.getState();
    setSettings(state.settings);
    setProjects(state.projects);
    setHistory(state.history);
    setRuns(state.run.runs);
    setLogs(state.run.logs);
    setRunStatus(state.run.status);
    setSteps(state.run.steps);
    setSecretBackend(state.secretBackend);
  }, []);

  useEffect(() => {
    if (!api) {
      setLoadError('RepoSync must be opened in its desktop window (Electron), not in a web browser.');
      setLoading(false);
      return undefined;
    }
    reload()
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));

    const unsubscribe = [
      api.onRunUpdate((run) => setRuns((current) => ({ ...current, [run.projectId]: run }))),
      api.onRunLog((entry) => setLogs((current) => {
        const next = [...current, entry];
        return next.length > MAX_LOGS ? next.slice(-MAX_LOGS) : next;
      })),
      api.onRunStatus(setRunStatus),
      api.onHistoryUpdated(setHistory),
      api.onProjectsUpdated(setProjects),
    ];
    return () => unsubscribe.forEach((off) => off());
  }, [reload]);

  // ---------- theme ----------
  useEffect(() => {
    const dark = !settings || settings.theme !== 'light';
    document.documentElement.classList.toggle('dark', dark);
  }, [settings]);

  const value = {
    loading,
    loadError,
    settings,
    setSettings,
    projects,
    setProjects,
    history,
    setHistory,
    runs,
    logs,
    setLogs,
    runStatus,
    steps,
    secretBackend,
    toasts,
    toast,
    dismissToast,
    confirm,
    confirmState,
    closeConfirm,
    action,
    reload,
    page,
    pageOptions,
    navigate,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  return useContext(AppContext);
}
