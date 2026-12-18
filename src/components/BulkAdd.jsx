import React, { useState } from 'react';
import { Plus, Trash2, FolderOpen, ClipboardPaste, Info } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';
import { Modal } from './ui';

// Bulk Add: add many projects (brands) at once from a table.
// Columns: Project Name, Source, Destination, Token, Commit Message.
// All other settings come from Settings defaults, and ZIP is always on.

function emptyRow(commitMessage) {
  return { name: '', sourcePath: '', destPath: '', token: '', commitMessage };
}

function isEmptyRow(row) {
  return !row.name.trim() && !row.sourcePath.trim() && !row.destPath.trim() && !row.token.trim();
}

// Excel / Google Sheets copy gives tab-separated text. Comma-separated also works.
function parsePastedText(text, defaultMessage) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const cells = (line.includes('\t') ? line.split('\t') : line.split(',')).map((c) => c.trim());
      return {
        name: cells[0] || '',
        sourcePath: cells[1] || '',
        destPath: cells[2] || '',
        token: cells[3] || '',
        commitMessage: cells[4] || defaultMessage,
      };
    });
}

export default function BulkAdd({ onClose, onSaved }) {
  const { settings, action, toast } = useApp();
  const defaultMessage = settings.defaults.commitMessage;
  const [rows, setRows] = useState([emptyRow(defaultMessage), emptyRow(defaultMessage), emptyRow(defaultMessage)]);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function updateRow(index, key, value) {
    setRows((list) => list.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  }

  function addRow() {
    setRows((list) => [...list, emptyRow(defaultMessage)]);
  }

  function removeRow(index) {
    setRows((list) => (list.length === 1 ? [emptyRow(defaultMessage)] : list.filter((row, i) => i !== index)));
  }

  async function browse(index, key) {
    const title = key === 'sourcePath' ? 'Select source folder' : 'Select destination folder';
    const folder = await api.selectFolder(title, rows[index][key]);
    if (folder) updateRow(index, key, folder);
  }

  function addPastedRows() {
    const pasted = parsePastedText(pasteText, defaultMessage);
    if (pasted.length === 0) return;
    const filled = rows.filter((row) => !isEmptyRow(row));
    setRows([...filled, ...pasted]);
    setPasteText('');
    setShowPaste(false);
  }

  const filledRows = rows.filter((row) => !isEmptyRow(row));

  async function saveAll() {
    setError('');
    if (filledRows.length === 0) {
      setError('Fill in at least one row.');
      return;
    }
    for (let i = 0; i < filledRows.length; i += 1) {
      const row = filledRows[i];
      if (!row.name.trim() || !row.sourcePath.trim() || !row.destPath.trim()) {
        setError('Row ' + (i + 1) + ': name, source and destination are required.');
        return;
      }
    }

    setSaving(true);
    const result = await action(() => api.bulkAddProjects(filledRows));
    setSaving(false);
    if (result) {
      onSaved(result.projects);
      toast(result.count + ' project(s) added', 'success');
    }
  }

  return (
    <Modal
      open
      extraWide
      title="Bulk Add Projects"
      subtitle="Add many brands at once. Other settings use your defaults from Settings."
      onClose={onClose}
      footer={(
        <>
          {error && <p className="mr-auto self-center text-sm text-red-600 dark:text-red-400">{error}</p>}
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={saveAll} disabled={saving}>
            {saving ? 'Saving...' : 'Save ' + filledRows.length + ' Project(s)'}
          </button>
        </>
      )}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <Info size={14} /> .env.zip will be created for every project. Empty rows are ignored. Empty token = global default token.
        </p>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setShowPaste(!showPaste)}><ClipboardPaste size={16} /> Paste from Excel</button>
          <button type="button" className="btn-secondary" onClick={addRow}><Plus size={16} /> Add Row</button>
        </div>
      </div>

      {showPaste && (
        <div className="mb-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <p className="mb-2 text-xs text-slate-500">
            Copy rows from Excel or Google Sheets and paste here. Column order: <b>Name, Source, Destination, Token, Commit Message</b>.
          </p>
          <textarea
            className="input h-32 font-mono text-xs"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Brand A\tD:\\Source\\brand-a\tD:\\Repos\\brand-a\ttoken123\tCreated'}
          />
          <div className="mt-2 flex justify-end">
            <button type="button" className="btn-primary" onClick={addPastedRows} disabled={!pasteText.trim()}>Add these rows</button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60">
            <tr>
              <th className="th w-10">#</th>
              <th className="th">Project Name</th>
              <th className="th">Source Folder</th>
              <th className="th">Destination Folder</th>
              <th className="th">Token</th>
              <th className="th">Commit Message</th>
              <th className="th w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((row, i) => (
              <tr key={i}>
                <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                <td className="px-2 py-2">
                  <input className="input min-w-[140px]" value={row.name} onChange={(e) => updateRow(i, 'name', e.target.value)} placeholder="Brand name" />
                </td>
                <td className="px-2 py-2">
                  <div className="flex min-w-[220px] gap-1">
                    <input className="input font-mono text-xs" value={row.sourcePath} onChange={(e) => updateRow(i, 'sourcePath', e.target.value)} placeholder="D:\Source\brand" />
                    <button type="button" className="icon-btn shrink-0" title="Browse" onClick={() => browse(i, 'sourcePath')}><FolderOpen size={16} /></button>
                  </div>
                </td>
                <td className="px-2 py-2">
                  <div className="flex min-w-[220px] gap-1">
                    <input className="input font-mono text-xs" value={row.destPath} onChange={(e) => updateRow(i, 'destPath', e.target.value)} placeholder="D:\Repos\brand" />
                    <button type="button" className="icon-btn shrink-0" title="Browse" onClick={() => browse(i, 'destPath')}><FolderOpen size={16} /></button>
                  </div>
                </td>
                <td className="px-2 py-2">
                  <input type="password" className="input min-w-[140px] font-mono text-xs" value={row.token} onChange={(e) => updateRow(i, 'token', e.target.value)} placeholder="Token" autoComplete="off" />
                </td>
                <td className="px-2 py-2">
                  <input className="input min-w-[140px]" value={row.commitMessage} onChange={(e) => updateRow(i, 'commitMessage', e.target.value)} placeholder={defaultMessage} />
                </td>
                <td className="px-2 py-2">
                  <button type="button" className="icon-btn hover:text-red-600" title="Remove row" onClick={() => removeRow(i)}><Trash2 size={16} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
