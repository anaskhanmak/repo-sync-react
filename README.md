# RepoSync

A Windows desktop app (Electron + React + Tailwind) that, for each project:

1. Validates the source and destination folders
2. Validates the destination Git repository, remote and branch
3. Copies files with **Robocopy** (`/E /XD .git /XX`, never `/MIR` or `/PURGE`)
4. Replaces `TOKEN` in `.env`, and in `.env.example` puts either the same token (default) or a placeholder
5. Creates `.env.zip` containing only `.env` (optional AES-256 password)
6. Runs `git add`, keeps `.env` out of Git, commits and pushes (the ZIP is committed too, unless that option is off)

## Bulk Add

On the Projects page, **Bulk Add** opens a table for adding many brands at once: Project Name, Source, Destination, Token and Commit Message. You can also paste rows copied from Excel or Google Sheets, in that column order. All other settings come from Settings, and `.env.zip` is created for every project.

## Requirements

- Windows 10/11
- Node.js 18 or newer
- Git in `PATH` (signed in, for example through Git Credential Manager)

## Run in development

```bat
npm install
npm run dev
```

## Run the tests

```bat
npm test
```

## Build the Windows installer

```bat
npm run dist
```

The `.exe` installer is written to `release\`.

## Where things are stored

| What | Where |
|---|---|
| Projects and settings | `%APPDATA%\RepoSync\config.json` |
| Execution history | `%APPDATA%\RepoSync\history.json` |
| Tokens and ZIP passwords | Windows Credential Manager → Generic credentials → `RepoSync` |

No token or password is ever written to config, history, logs, exports or backups.

## Safety rules built in

- The destination `.git` folder is never copied over, changed or deleted, and RepoSync never runs `git init`.
- If the destination has no `.git` folder, the run still continues: files are copied, the token is updated and the ZIP is made. Only the Git steps are skipped, with a warning.
- Files that exist only in the destination are kept.
- If the source `.gitignore` replaces the destination one, any destination entries that would be lost are added back.
- `.env` is added to `.gitignore`. The ZIP is committed by default; turn off "Commit and push .env.zip to Git" to ignore it instead. If one of them was committed before, it is untracked (the file stays on disk). Before each commit, any staged `.env` file is removed from the commit.
- Robocopy exit codes 0–7 count as success, and 8 or higher as failure.
- **Stop** ends Robocopy right away. A running Git command is allowed to finish, so the repository is never left half-written.
- **Pause** takes effect between steps.
- The same project can't run twice at once. Settings controls how many projects run in parallel.
- The UI has no Node access (`contextIsolation` on, `nodeIntegration` off, sandbox on). All IPC input is validated, and processes run with argument arrays instead of a shell.

## Project structure

```
electron/
  main.js        window + app start
  preload.js     the small API the UI can call
  ipc.js         IPC handlers (validated)
  validate.js    input validation
  store.js       config + history files
  secrets.js     Windows Credential Manager
  resolve.js     "Same as Source 1" inheritance
  runner.js      queue, concurrency, pause, cancel, history
  exec.js        safe process runner + secret masking
  steps/         folders, copy (Robocopy), env, zip, git
src/
  pages/         Dashboard, Projects, Execution, History, Settings
  components/    shared UI, project form, sidebar, toasts
tests/run-tests.js
```
"# repo-sync-react" 
