// Secret storage using Windows Credential Manager (via @napi-rs/keyring).
// Each secret is saved as a generic credential with the service name "RepoSync".
//
// Keys used:
//   global:token             global default token
//   global:zipPassword       global default ZIP password
//   project:<id>:token       project token
//   project:<id>:zipPassword project ZIP password
//
// If the keyring module can't load (for example on a non-Windows dev machine),
// we fall back to Electron safeStorage (DPAPI on Windows) so the app still works.

const fs = require('fs');
const path = require('path');

const SERVICE = 'RepoSync';

let Entry = null;
try {
  Entry = require('@napi-rs/keyring').Entry;
} catch (err) {
  Entry = null;
}

let fallbackFile = '';
let memory = {}; // used only when neither keyring nor safeStorage is available (tests)

function init(dataDir) {
  fallbackFile = path.join(dataDir, 'secrets.dat');
}

function backendName() {
  return Entry ? 'Windows Credential Manager' : 'Encrypted local file (fallback)';
}

// ---------- fallback (safeStorage) ----------

function getSafeStorage() {
  try {
    const { safeStorage } = require('electron');
    if (safeStorage && safeStorage.isEncryptionAvailable()) return safeStorage;
  } catch (err) { /* not running inside Electron */ }
  return null;
}

function readFallback() {
  const safe = getSafeStorage();
  if (!safe) return memory;
  try {
    if (!fs.existsSync(fallbackFile)) return {};
    const text = safe.decryptString(fs.readFileSync(fallbackFile));
    return JSON.parse(text);
  } catch (err) {
    return {};
  }
}

function writeFallback(data) {
  const safe = getSafeStorage();
  if (!safe) { memory = data; return; }
  fs.writeFileSync(fallbackFile, safe.encryptString(JSON.stringify(data)));
}

// ---------- public API ----------

function setSecret(key, value) {
  if (!value) return deleteSecret(key);
  if (Entry) {
    new Entry(SERVICE, key).setPassword(String(value));
    return;
  }
  const data = readFallback();
  data[key] = String(value);
  writeFallback(data);
}

function getSecret(key) {
  if (Entry) {
    try {
      const value = new Entry(SERVICE, key).getPassword();
      return value || '';
    } catch (err) {
      return '';
    }
  }
  return readFallback()[key] || '';
}

function deleteSecret(key) {
  if (Entry) {
    try {
      const entry = new Entry(SERVICE, key);
      if (typeof entry.deletePassword === 'function') entry.deletePassword();
      else if (typeof entry.deleteCredential === 'function') entry.deleteCredential();
    } catch (err) { /* nothing stored */ }
    return;
  }
  const data = readFallback();
  delete data[key];
  writeFallback(data);
}

function projectKey(id, name) {
  return 'project:' + id + ':' + name;
}

module.exports = { init, setSecret, getSecret, deleteSecret, projectKey, backendName };
