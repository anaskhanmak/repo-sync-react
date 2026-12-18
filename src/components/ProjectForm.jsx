import React, { useState } from 'react';
import { Link2, ShieldAlert, ShieldCheck, Info } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';
import { Modal, Field, FolderInput, SecretInput, Toggle } from './ui';
import { listToText, textToList } from '../utils';

const INHERIT_ITEMS = [
  { key: 'token', label: 'Token' },
  { key: 'commitMessage', label: 'Commit Message' },
  { key: 'branch', label: 'Git Branch' },
  { key: 'copy', label: 'Copy Settings' },
  { key: 'env', label: 'Environment Settings' },
  { key: 'zip', label: 'ZIP Settings' },
  { key: 'git', label: 'Git Settings' },
];

function emptyProject(settings) {
  const d = settings.defaults;
  return {
    id: '',
    name: '',
    sourcePath: '',
    destPath: '',
    enabled: true,
    commitMessage: d.commitMessage,
    branch: d.branch,
    hasToken: false,
    hasZipPassword: false,
    copy: { ...d.copy },
    env: { ...d.env },
    zip: { ...d.zip, fileName: d.zipFileName || '.env.zip' },
    git: { ...d.git },
    inherit: { token: false, commitMessage: false, branch: false, copy: false, env: false, zip: false, git: false },
  };
}

function GroupTitle({ children, inherited }) {
  return (
    <div className="mb-3 mt-7 flex items-center gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
      <h3 className="text-sm font-semibold">{children}</h3>
      {inherited && (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
          <Link2 size={11} /> Same as Source 1
        </span>
      )}
    </div>
  );
}

export default function ProjectForm({ project, onClose, onSaved }) {
  const { settings, projects, action } = useApp();
  const [form, setForm] = useState(() => (project ? JSON.parse(JSON.stringify(project)) : emptyProject(settings)));
  const [token, setToken] = useState(undefined);         // undefined = keep saved value
  const [zipPassword, setZipPassword] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const source1 = projects[0];
  const isFirst = !source1 || source1.id === form.id;
  const inherit = form.inherit;

  // Values shown in the form: Source 1's when inherited, otherwise this project's.
  function shown(key) {
    return !isFirst && inherit[key] ? source1 : form;
  }

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function setGroup(group, key, value) {
    setForm((f) => ({ ...f, [group]: { ...f[group], [key]: value } }));
  }

  function setInherit(key, value) {
    setForm((f) => ({ ...f, inherit: { ...f.inherit, [key]: value } }));
  }

  function setAllInherit(value) {
    const next = {};
    INHERIT_ITEMS.forEach((i) => { next[i.key] = value; });
    set('inherit', next);
  }

  const allInherited = INHERIT_ITEMS.every((i) => inherit[i.key]);

  async function save() {
    setError('');
    if (!form.name.trim()) return setError('Project name is required.');
    if (!form.sourcePath.trim()) return setError('Select a source folder.');
    if (!form.destPath.trim()) return setError('Select a destination folder.');
    if (form.sourcePath.trim().toLowerCase() === form.destPath.trim().toLowerCase()) {
      return setError('Source and destination must be different folders.');
    }

    setSaving(true);
    const saved = await action(() => api.saveProject(form, token, zipPassword), project ? 'Project updated' : 'Project added');
    setSaving(false);
    if (saved) onSaved(saved);
    return undefined;
  }

  const zip = shown('zip').zip;
  const zipPasswordSaved = form.hasZipPassword || settings.hasGlobalZipPassword;
  const zipInherited = !isFirst && inherit.zip;
  const zipPasswordReady = zipPassword ? true : zipPassword === undefined && zipPasswordSaved;
  const zipEncryptedOk = zip.encrypt && (zipInherited || zipPasswordReady);
  const tokenSaved = form.hasToken;
  // Is there any token this project can use? (typed now, saved, inherited from Source 1, or global)
  let tokenAvailable = settings.hasGlobalToken;
  if (!isFirst && inherit.token) tokenAvailable = tokenAvailable || source1.hasToken;
  else tokenAvailable = tokenAvailable || !!token || (token === undefined && tokenSaved);

  return (
    <Modal
      open
      wide
      title={project ? 'Edit Project' : 'Add New Project'}
      subtitle={isFirst ? 'This is Source 1. Other projects can inherit its settings.' : 'Paths are always set per project.'}
      onClose={onClose}
      footer={(
        <>
          {error && <p className="mr-auto self-center text-sm text-red-600 dark:text-red-400">{error}</p>}
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Project'}</button>
        </>
      )}
    >
      {/* Basic */}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Project Name" className="col-span-2 sm:col-span-1">
          <input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="My API Service" autoFocus />
        </Field>
        <div className="col-span-2 flex items-end sm:col-span-1">
          <Toggle checked={form.enabled} onChange={(v) => set('enabled', v)} label={form.enabled ? 'Enabled' : 'Disabled'} />
        </div>
        <Field label="Source Folder" className="col-span-2">
          <FolderInput value={form.sourcePath} onChange={(v) => set('sourcePath', v)} placeholder="D:\Projects\source-app" dialogTitle="Select source folder" />
        </Field>
        <Field label="Destination Folder (Git repository)" className="col-span-2" hint="Its .git folder is never overwritten or deleted. Files not in the source are kept.">
          <FolderInput value={form.destPath} onChange={(v) => set('destPath', v)} placeholder="D:\Repos\destination-app" dialogTitle="Select destination folder" />
        </Field>
      </div>

      {/* Inheritance */}
      {!isFirst && (
        <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold"><Link2 size={15} /> Same as Source 1</div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">Use settings from &quot;{source1.name}&quot;. Turn individual items off to override them.</p>
            </div>
            <Toggle checked={allInherited} onChange={setAllInherit} label="All" />
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {INHERIT_ITEMS.map((item) => (
              <label key={item.key} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={!!inherit[item.key]} onChange={(e) => setInherit(item.key, e.target.checked)} />
                {item.label}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Token, commit, branch */}
      <GroupTitle>Token, Commit &amp; Branch</GroupTitle>
      <div className="grid grid-cols-2 gap-4">
        <Field
          label="Token"
          className="col-span-2"
          hint={!isFirst && inherit.token
            ? 'Uses the token saved on Source 1.'
            : 'Stored in Windows Credential Manager. Leave empty to use the global default token.'}
        >
          <SecretInput
            saved={tokenSaved && token === undefined}
            value={token || ''}
            onChange={setToken}
            onClear={() => { setToken(''); set('hasToken', false); }}
            placeholder={!isFirst && inherit.token
              ? 'Inherited from ' + source1.name
              : settings.hasGlobalToken ? 'Empty = use global default token' : 'Paste token'}
            disabled={!isFirst && inherit.token}
          />
          {!tokenAvailable && (
            <p className="mt-1.5 flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
              <ShieldAlert size={14} /> No token set. Paste the real token here, otherwise TOKEN Replacement will fail.
            </p>
          )}
        </Field>
        <Field label="Commit Message">
          <input className="input" value={shown('commitMessage').commitMessage} onChange={(e) => set('commitMessage', e.target.value)} disabled={!isFirst && inherit.commitMessage} placeholder={settings.defaults.commitMessage} />
        </Field>
        <Field label="Git Branch">
          <input className="input font-mono text-xs" value={shown('branch').branch} onChange={(e) => set('branch', e.target.value)} disabled={!isFirst && inherit.branch} placeholder={settings.defaults.branch} />
        </Field>
      </div>

      {/* Copy */}
      <GroupTitle inherited={!isFirst && inherit.copy}>Copy Settings (Robocopy)</GroupTitle>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Exclude folders" hint="Comma separated. .git is always excluded.">
          <input className="input" value={listToText(shown('copy').copy.excludeDirs)} onChange={(e) => setGroup('copy', 'excludeDirs', textToList(e.target.value))} disabled={!isFirst && inherit.copy} placeholder="node_modules, dist" />
        </Field>
        <Field label="Exclude files" hint="Comma separated, wildcards allowed.">
          <input className="input" value={listToText(shown('copy').copy.excludeFiles)} onChange={(e) => setGroup('copy', 'excludeFiles', textToList(e.target.value))} disabled={!isFirst && inherit.copy} placeholder="*.log, *.tmp" />
        </Field>
        <Field label="Threads">
          <input type="number" min="1" max="128" className="input" value={shown('copy').copy.threads} onChange={(e) => setGroup('copy', 'threads', e.target.value)} disabled={!isFirst && inherit.copy} />
        </Field>
        <Field label="Retries / wait (seconds)">
          <div className="flex gap-2">
            <input type="number" min="0" className="input" value={shown('copy').copy.retries} onChange={(e) => setGroup('copy', 'retries', e.target.value)} disabled={!isFirst && inherit.copy} />
            <input type="number" min="0" className="input" value={shown('copy').copy.waitSeconds} onChange={(e) => setGroup('copy', 'waitSeconds', e.target.value)} disabled={!isFirst && inherit.copy} />
          </div>
        </Field>
      </div>

      {/* Env */}
      <GroupTitle inherited={!isFirst && inherit.env}>Environment Settings</GroupTitle>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Token variable name">
          <input className="input font-mono text-xs" value={shown('env').env.tokenKey} onChange={(e) => setGroup('env', 'tokenKey', e.target.value)} disabled={!isFirst && inherit.env} />
        </Field>
        <Field label=".env.example placeholder" hint={shown('env').env.exampleUsesRealToken ? 'Not used: .env.example gets the real token.' : 'Dummy value written to .env.example.'}>
          <input className="input font-mono text-xs" value={shown('env').env.placeholder} onChange={(e) => setGroup('env', 'placeholder', e.target.value)} disabled={(!isFirst && inherit.env) || shown('env').env.exampleUsesRealToken} />
        </Field>
        <div className="col-span-2">
          <Toggle checked={shown('env').env.exampleUsesRealToken} onChange={(v) => setGroup('env', 'exampleUsesRealToken', v)} disabled={!isFirst && inherit.env} label="Put the same real token in .env.example" />
          {shown('env').env.exampleUsesRealToken && (
            <p className="mt-2 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
              <ShieldAlert size={14} /> .env.example is committed and pushed, so the real token will be visible in the Git repository.
            </p>
          )}
        </div>
        <Toggle checked={shown('env').env.createEnvIfMissing} onChange={(v) => setGroup('env', 'createEnvIfMissing', v)} disabled={!isFirst && inherit.env} label="Create .env if missing" />
        <Toggle checked={shown('env').env.updateExample} onChange={(v) => setGroup('env', 'updateExample', v)} disabled={!isFirst && inherit.env} label="Update .env.example" />
      </div>

      {/* ZIP */}
      <GroupTitle inherited={!isFirst && inherit.zip}>ZIP Settings</GroupTitle>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <Toggle checked={zip.enabled} onChange={(v) => setGroup('zip', 'enabled', v)} disabled={!isFirst && inherit.zip} label="Generate .env ZIP after updating the token" />
        </div>
        <Field label="ZIP filename">
          <input className="input font-mono text-xs" value={zip.fileName} onChange={(e) => setGroup('zip', 'fileName', e.target.value)} disabled={(!isFirst && inherit.zip) || !zip.enabled} />
        </Field>
        <Field label="If the ZIP already exists">
          <select className="input" value={zip.overwrite} onChange={(e) => setGroup('zip', 'overwrite', e.target.value)} disabled={(!isFirst && inherit.zip) || !zip.enabled}>
            <option value="always">Overwrite automatically</option>
            <option value="ask">Ask before overwriting</option>
          </select>
        </Field>
        <Field label="Output folder" className="col-span-2" hint="Leave empty to save the ZIP in the destination folder.">
          <FolderInput value={zip.outputDir} onChange={(v) => setGroup('zip', 'outputDir', v)} placeholder="Destination folder" disabled={(!isFirst && inherit.zip) || !zip.enabled} dialogTitle="Select ZIP output folder" />
        </Field>
        <div className="col-span-2">
          <Toggle checked={zip.commitToGit} onChange={(v) => setGroup('zip', 'commitToGit', v)} disabled={(!isFirst && inherit.zip) || !zip.enabled} label="Commit and push .env.zip to Git" />
        </div>
        <div className="col-span-2">
          <Toggle checked={zip.encrypt} onChange={(v) => setGroup('zip', 'encrypt', v)} disabled={(!isFirst && inherit.zip) || !zip.enabled} label="Password protect (AES-256)" />
        </div>
        {zip.enabled && zip.encrypt && (isFirst || !inherit.zip) && (
          <Field label="ZIP password" className="col-span-2" hint={settings.hasGlobalZipPassword ? 'Leave empty to use the global ZIP password.' : 'Stored in Windows Credential Manager.'}>
            <SecretInput
              saved={form.hasZipPassword && zipPassword === undefined}
              value={zipPassword || ''}
              onChange={setZipPassword}
              onClear={() => { setZipPassword(''); set('hasZipPassword', false); }}
              placeholder="Enter ZIP password"
            />
          </Field>
        )}
        {zip.enabled && (
          <div className="col-span-2">
            {zip.encrypt ? (
              zipEncryptedOk ? (
                <p className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400"><ShieldCheck size={14} /> The ZIP will be encrypted with AES-256.</p>
              ) : (
                <p className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400"><ShieldAlert size={14} /> No ZIP password saved yet. The run will fail until one is set.</p>
              )
            ) : (
              <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                <ShieldAlert size={14} />
                {zip.commitToGit
                  ? 'The ZIP is NOT encrypted and will be pushed to Git. Anyone with access to the repository can read the token.'
                  : 'The ZIP will NOT be encrypted. Anyone who gets the file can read the token.'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Git */}
      <GroupTitle inherited={!isFirst && inherit.git}>Git Settings</GroupTitle>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Remote name">
          <input className="input font-mono text-xs" value={shown('git').git.remote} onChange={(e) => setGroup('git', 'remote', e.target.value)} disabled={!isFirst && inherit.git} />
        </Field>
        <div />
        <Toggle checked={shown('git').git.pushEnabled} onChange={(v) => setGroup('git', 'pushEnabled', v)} disabled={!isFirst && inherit.git} label="Push after commit" />
        <Toggle checked={shown('git').git.setUpstream} onChange={(v) => setGroup('git', 'setUpstream', v)} disabled={!isFirst && inherit.git} label="Set upstream (-u)" />
        <Toggle checked={shown('git').git.createBranchIfMissing} onChange={(v) => setGroup('git', 'createBranchIfMissing', v)} disabled={!isFirst && inherit.git} label="Create branch if missing" />
        <Toggle checked={shown('git').git.pullBeforePush} onChange={(v) => setGroup('git', 'pullBeforePush', v)} disabled={!isFirst && inherit.git} label="Pull (rebase) before push" />
      </div>

      <p className="mt-6 flex items-start gap-2 text-xs text-slate-500">
        <Info size={14} className="mt-0.5 shrink-0" />
        .env is always added to .gitignore and is never committed. .env.example is committed{zip.enabled && zip.commitToGit ? ', and so is the ZIP' : ''}.
      </p>
    </Modal>
  );
}
