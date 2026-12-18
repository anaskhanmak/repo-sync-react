import React, { useState } from 'react';
import { Save, Download, Upload, DatabaseBackup, ArchiveRestore, ShieldCheck, Sun, Moon } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';
import { PageHeader, Section, Field, SecretInput, Toggle } from '../components/ui';
import { listToText, textToList } from '../utils';

export default function Settings() {
  const { settings, setSettings, setProjects, setHistory, secretBackend, action, confirm, toast, reload } = useApp();
  const [form, setForm] = useState(() => JSON.parse(JSON.stringify(settings)));
  const [token, setToken] = useState(undefined);
  const [zipPassword, setZipPassword] = useState(undefined);
  const [saving, setSaving] = useState(false);

  const d = form.defaults;

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }
  function setDefault(key, value) {
    setForm((f) => ({ ...f, defaults: { ...f.defaults, [key]: value } }));
  }
  function setGroup(group, key, value) {
    setForm((f) => ({ ...f, defaults: { ...f.defaults, [group]: { ...f.defaults[group], [key]: value } } }));
  }

  async function save() {
    setSaving(true);
    const saved = await action(() => api.saveSettings(form, token, zipPassword), 'Settings saved');
    setSaving(false);
    if (saved) {
      setSettings(saved);
      setForm(JSON.parse(JSON.stringify(saved)));
      setToken(undefined);
      setZipPassword(undefined);
    }
  }

  async function exportConfig() {
    const file = await action(() => api.exportConfig());
    if (file) toast('Exported to ' + file, 'success');
  }

  async function importConfig() {
    const result = await action(() => api.importConfig());
    if (result) {
      setProjects(result.projects);
      toast('Imported ' + result.count + ' project(s). Add their tokens before running.', 'success');
    }
  }

  async function createBackup() {
    const file = await action(() => api.createBackup());
    if (file) toast('Backup saved to ' + file, 'success');
  }

  async function restoreBackup() {
    const ok = await confirm({
      title: 'Restore from backup?',
      message: 'Your current projects, settings and history will be replaced by the backup. Saved tokens in Credential Manager are kept.',
      confirmText: 'Choose backup file',
      danger: true,
    });
    if (!ok) return;
    const result = await action(() => api.restoreBackup());
    if (result) {
      await reload();
      const state = await api.getState();
      setForm(JSON.parse(JSON.stringify(state.settings)));
      setHistory(state.history);
      toast('Backup restored', 'success');
    }
  }

  return (
    <div>
      <PageHeader title="Settings" description="Global defaults used by new projects and as fallbacks.">
        <button type="button" className="btn-primary" onClick={save} disabled={saving}><Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}</button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Section title="General">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Theme">
              <div className="flex gap-2">
                <button type="button" className={form.theme === 'dark' ? 'btn-primary' : 'btn-secondary'} onClick={() => set('theme', 'dark')}><Moon size={15} /> Dark</button>
                <button type="button" className={form.theme === 'light' ? 'btn-primary' : 'btn-secondary'} onClick={() => set('theme', 'light')}><Sun size={15} /> Light</button>
              </div>
            </Field>
            <Field label="Projects running at the same time" hint="1 to 8">
              <input type="number" min="1" max="8" className="input" value={form.concurrency} onChange={(e) => set('concurrency', e.target.value)} />
            </Field>
          </div>
        </Section>

        <Section title="Defaults" description="Used when a project leaves these empty.">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Global Default Token" className="col-span-2" hint="Stored in Windows Credential Manager.">
              <SecretInput
                saved={form.hasGlobalToken && token === undefined}
                value={token || ''}
                onChange={setToken}
                onClear={() => { setToken(''); set('hasGlobalToken', false); }}
                placeholder="Paste default token"
              />
            </Field>
            <Field label="Default Commit Message" className="col-span-2">
              <input className="input" value={d.commitMessage} onChange={(e) => setDefault('commitMessage', e.target.value)} />
            </Field>
            <Field label="Default Git Branch">
              <input className="input font-mono text-xs" value={d.branch} onChange={(e) => setDefault('branch', e.target.value)} />
            </Field>
            <Field label="Default ZIP Filename">
              <input className="input font-mono text-xs" value={d.zipFileName} onChange={(e) => setDefault('zipFileName', e.target.value)} />
            </Field>
          </div>
        </Section>

        <Section title="ZIP Password" description="Used for encrypted ZIPs when a project has no password of its own.">
          <SecretInput
            saved={form.hasGlobalZipPassword && zipPassword === undefined}
            value={zipPassword || ''}
            onChange={setZipPassword}
            onClear={() => { setZipPassword(''); set('hasGlobalZipPassword', false); }}
            placeholder="Global ZIP password"
          />
          <div className="mt-4 grid grid-cols-2 gap-4">
            <Toggle checked={d.zip.encrypt} onChange={(v) => setGroup('zip', 'encrypt', v)} label="Encrypt new projects' ZIPs" />
            <Toggle checked={d.zip.enabled} onChange={(v) => setGroup('zip', 'enabled', v)} label="Generate ZIP by default" />
            <Toggle checked={d.zip.commitToGit} onChange={(v) => setGroup('zip', 'commitToGit', v)} label="Commit .env.zip to Git" />
            <Field label="If the ZIP already exists" className="col-span-2">
              <select className="input" value={d.zip.overwrite} onChange={(e) => setGroup('zip', 'overwrite', e.target.value)}>
                <option value="always">Overwrite automatically</option>
                <option value="ask">Ask before overwriting</option>
              </select>
            </Field>
          </div>
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><ShieldCheck size={14} /> Secret storage: {secretBackend}</p>
        </Section>

        <Section title="Default Copy Settings">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Exclude folders" hint=".git is always excluded">
              <input className="input" value={listToText(d.copy.excludeDirs)} onChange={(e) => setGroup('copy', 'excludeDirs', textToList(e.target.value))} />
            </Field>
            <Field label="Exclude files">
              <input className="input" value={listToText(d.copy.excludeFiles)} onChange={(e) => setGroup('copy', 'excludeFiles', textToList(e.target.value))} />
            </Field>
            <Field label="Threads">
              <input type="number" min="1" max="128" className="input" value={d.copy.threads} onChange={(e) => setGroup('copy', 'threads', e.target.value)} />
            </Field>
            <Field label="Retries / wait (seconds)">
              <div className="flex gap-2">
                <input type="number" min="0" className="input" value={d.copy.retries} onChange={(e) => setGroup('copy', 'retries', e.target.value)} />
                <input type="number" min="0" className="input" value={d.copy.waitSeconds} onChange={(e) => setGroup('copy', 'waitSeconds', e.target.value)} />
              </div>
            </Field>
            <Field label="Token variable name">
              <input className="input font-mono text-xs" value={d.env.tokenKey} onChange={(e) => setGroup('env', 'tokenKey', e.target.value)} />
            </Field>
            <Field label=".env.example placeholder">
              <input className="input font-mono text-xs" value={d.env.placeholder} onChange={(e) => setGroup('env', 'placeholder', e.target.value)} disabled={d.env.exampleUsesRealToken} />
            </Field>
            <div className="col-span-2">
              <Toggle checked={d.env.exampleUsesRealToken} onChange={(v) => setGroup('env', 'exampleUsesRealToken', v)} label="New projects: put the same real token in .env.example (it gets pushed to Git)" />
            </div>
          </div>
        </Section>

        <Section title="Default Git Settings">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Remote name" className="col-span-2">
              <input className="input font-mono text-xs" value={d.git.remote} onChange={(e) => setGroup('git', 'remote', e.target.value)} />
            </Field>
            <Toggle checked={d.git.pushEnabled} onChange={(v) => setGroup('git', 'pushEnabled', v)} label="Push after commit" />
            <Toggle checked={d.git.setUpstream} onChange={(v) => setGroup('git', 'setUpstream', v)} label="Set upstream (-u)" />
            <Toggle checked={d.git.createBranchIfMissing} onChange={(v) => setGroup('git', 'createBranchIfMissing', v)} label="Create branch if missing" />
            <Toggle checked={d.git.pullBeforePush} onChange={(v) => setGroup('git', 'pullBeforePush', v)} label="Pull (rebase) before push" />
          </div>
        </Section>

        <Section title="Import, Export & Backup" description="Tokens and passwords are never written to these files.">
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="btn-secondary" onClick={exportConfig}><Download size={16} /> Export Configurations</button>
            <button type="button" className="btn-secondary" onClick={importConfig}><Upload size={16} /> Import Configurations</button>
            <button type="button" className="btn-secondary" onClick={createBackup}><DatabaseBackup size={16} /> Create Backup</button>
            <button type="button" className="btn-secondary" onClick={restoreBackup}><ArchiveRestore size={16} /> Restore Backup</button>
          </div>
        </Section>
      </div>
    </div>
  );
}
