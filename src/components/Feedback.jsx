import React from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { useApp } from '../AppContext';
import { Modal } from './ui';

const TOAST_ICONS = {
  success: <CheckCircle2 size={18} className="text-emerald-500" />,
  error: <XCircle size={18} className="text-red-500" />,
  warning: <AlertTriangle size={18} className="text-amber-500" />,
  info: <Info size={18} className="text-sky-500" />,
};

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-96 flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="card pointer-events-auto flex items-start gap-3 px-4 py-3 shadow-lg">
          <div className="mt-0.5">{TOAST_ICONS[t.type] || TOAST_ICONS.info}</div>
          <p className="flex-1 text-sm">{t.message}</p>
          <button type="button" className="text-slate-400 hover:text-slate-600" onClick={() => dismissToast(t.id)}><X size={16} /></button>
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const { confirmState, closeConfirm } = useApp();
  if (!confirmState) return null;
  return (
    <Modal
      open
      title={confirmState.title || 'Are you sure?'}
      onClose={() => closeConfirm(false)}
      footer={(
        <>
          <button type="button" className="btn-secondary" onClick={() => closeConfirm(false)}>Cancel</button>
          <button type="button" className={confirmState.danger ? 'btn-danger' : 'btn-primary'} onClick={() => closeConfirm(true)}>
            {confirmState.confirmText || 'Confirm'}
          </button>
        </>
      )}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">{confirmState.message}</p>
    </Modal>
  );
}
