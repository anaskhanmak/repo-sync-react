import React, { useEffect, useState } from 'react';
import {
  CheckCircle2, XCircle, AlertTriangle, Loader2, Clock, CircleDashed, Ban, MinusCircle, X, FolderOpen, Eye, EyeOff, KeyRound,
} from 'lucide-react';
import { api } from '../api';

const STATUS_STYLES = {
  success: { label: 'Success', icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/30' },
  warning: { label: 'Warning', icon: AlertTriangle, cls: 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-400 dark:ring-amber-500/30' },
  failed: { label: 'Failed', icon: XCircle, cls: 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/10 dark:text-red-400 dark:ring-red-500/30' },
  running: { label: 'Running', icon: Loader2, cls: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-400 dark:ring-sky-500/30', spin: true },
  queued: { label: 'Queued', icon: Clock, cls: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/30' },
  pending: { label: 'Pending', icon: CircleDashed, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-600/40' },
  cancelled: { label: 'Cancelled', icon: Ban, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-600/40' },
  skipped: { label: 'Skipped', icon: MinusCircle, cls: 'bg-slate-100 text-slate-500 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-500 dark:ring-slate-600/40' },
};

export function StatusBadge({ status, label }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.pending;
  const Icon = style.icon;
  return (
    <span className={'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ' + style.cls}>
      <Icon size={12} className={style.spin ? 'animate-spin' : ''} />
      {label || style.label}
    </span>
  );
}

export function StatusIcon({ status, size = 16 }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.pending;
  const Icon = style.icon;
  const colors = {
    success: 'text-emerald-500', warning: 'text-amber-500', failed: 'text-red-500', running: 'text-sky-500',
    queued: 'text-indigo-400', pending: 'text-slate-400', cancelled: 'text-slate-400', skipped: 'text-slate-400',
  };
  return <Icon size={size} className={(colors[status] || 'text-slate-400') + (style.spin ? ' animate-spin' : '')} />;
}

export function ProgressBar({ value, status }) {
  const colors = {
    failed: 'bg-red-500', warning: 'bg-amber-500', success: 'bg-emerald-500', cancelled: 'bg-slate-400',
  };
  const color = colors[status] || 'bg-indigo-500';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
      <div className={'h-full rounded-full transition-all duration-300 ' + color} style={{ width: Math.max(0, Math.min(100, value || 0)) + '%' }} />
    </div>
  );
}

export function Toggle({ checked, onChange, disabled, label }) {
  return (
    <label className={'inline-flex select-none items-center gap-2 ' + (disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
      <button
        type="button"
        role="switch"
        aria-checked={!!checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ' + (checked ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700')}
      >
        <span className={'inline-block h-4 w-4 transform rounded-full bg-white shadow transition ' + (checked ? 'translate-x-4' : 'translate-x-0.5')} />
      </button>
      {label && <span className="text-sm text-slate-700 dark:text-slate-300">{label}</span>}
    </label>
  );
}

export function Modal({ open, title, subtitle, onClose, children, footer, wide, extraWide }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-6 backdrop-blur-sm">
      <div className={'card flex max-h-full w-full flex-col ' + (extraWide ? 'max-w-7xl' : wide ? 'max-w-4xl' : 'max-w-md')}>
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, children }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
        <Icon size={22} />
      </div>
      <h3 className="font-semibold">{title}</h3>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{text}</p>}
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, description, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Field({ label, hint, children, className }) {
  return (
    <div className={className}>
      {label && <label className="label">{label}</label>}
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">{hint}</p>}
    </div>
  );
}

// Text input with a "Browse" button that opens the native Windows folder dialog.
export function FolderInput({ value, onChange, placeholder, disabled, dialogTitle }) {
  async function browse() {
    try {
      const folder = await api.selectFolder(dialogTitle || 'Select folder', value);
      if (folder) onChange(folder);
    } catch (err) { /* dialog closed */ }
  }
  return (
    <div className="flex gap-2">
      <input className="input font-mono text-xs" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={disabled} />
      <button type="button" className="btn-secondary shrink-0" onClick={browse} disabled={disabled}>
        <FolderOpen size={16} /> Browse
      </button>
    </div>
  );
}

// Password-style input for secrets. Empty = keep the saved value.
export function SecretInput({ saved, value, onChange, onClear, placeholder, disabled }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <KeyRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type={show ? 'text' : 'password'}
            className="input pl-8 pr-9 font-mono text-xs"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={saved ? '•••••••• saved - type to replace' : placeholder}
            disabled={disabled}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" onClick={() => setShow(!show)} tabIndex={-1}>
            {show ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        {saved && onClear && (
          <button type="button" className="btn-secondary shrink-0" onClick={onClear} disabled={disabled}>Remove</button>
        )}
      </div>
    </div>
  );
}

export function Section({ title, description, children, right }) {
  return (
    <div className="card p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold">{title}</h3>
          {description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Spinner({ text }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
      <Loader2 size={18} className="animate-spin" /> {text || 'Loading...'}
    </div>
  );
}
