// Step: ZIP Generation.
// Creates a ZIP that contains ONLY the updated .env file (stored as ".env").
// Optional AES-256 encryption via archiver-zip-encrypted.

const fs = require('fs');
const path = require('path');

let archiver = null;
let encryptedRegistered = false;

function loadArchiver(encrypt) {
  if (!archiver) archiver = require('archiver');
  if (encrypt && !encryptedRegistered) {
    archiver.registerFormat('zip-encrypted', require('archiver-zip-encrypted'));
    encryptedRegistered = true;
  }
  return archiver;
}

function zipTarget(p) {
  const outputDir = p.zip.outputDir || p.destPath;
  return path.resolve(outputDir, p.zip.fileName || '.env.zip');
}

function writeZip(envFile, zipFile, password) {
  return new Promise((resolve, reject) => {
    const lib = loadArchiver(!!password);
    const archive = password
      ? lib.create('zip-encrypted', { zlib: { level: 9 }, encryptionMethod: 'aes256', password })
      : lib.create('zip', { zlib: { level: 9 } });

    const tmp = zipFile + '.tmp';
    const output = fs.createWriteStream(tmp);

    output.on('close', () => {
      try {
        if (fs.existsSync(zipFile)) fs.unlinkSync(zipFile);
        fs.renameSync(tmp, zipFile);
        resolve(archive.pointer());
      } catch (err) {
        reject(err);
      }
    });
    output.on('error', reject);
    archive.on('error', (err) => {
      try { fs.unlinkSync(tmp); } catch (e) { /* ignore */ }
      reject(err);
    });

    archive.pipe(output);
    archive.file(envFile, { name: '.env' });
    archive.finalize();
  });
}

async function generateZip(ctx) {
  const p = ctx.p;
  if (!p.zip.enabled) return { status: 'skipped', message: 'ZIP generation disabled' };

  const zipFile = zipTarget(p);
  const envFile = path.join(p.destPath, '.env');
  const encrypt = !!p.zip.encrypt;

  if (encrypt && !p.zipPassword) {
    throw new Error('ZIP encryption is on but no ZIP password is saved. Add one in the project or in Settings.');
  }

  if (ctx.dryRun) {
    ctx.log('info', '[Dry run] Would create ' + zipFile + ' containing only .env' + (encrypt ? ' (AES-256 encrypted)' : ' (NOT encrypted)'));
    if (fs.existsSync(zipFile)) ctx.log('info', '[Dry run] Existing ZIP would be ' + (p.zip.overwrite === 'ask' ? 'overwritten after asking' : 'overwritten'));
    return { status: 'success', message: encrypt ? 'Encrypted ZIP' : 'Unencrypted ZIP' };
  }

  if (!ctx.state.envReady || !fs.existsSync(envFile)) {
    return { status: 'warning', message: 'No .env file - ZIP skipped' };
  }

  if (p.zip.outputDir && !fs.existsSync(p.zip.outputDir)) {
    throw new Error('ZIP output folder does not exist: ' + p.zip.outputDir);
  }

  if (fs.existsSync(zipFile) && p.zip.overwrite === 'ask') {
    const ok = await ctx.askOverwrite(zipFile);
    if (!ok) {
      ctx.log('warning', 'Kept the existing ZIP (overwrite declined).');
      return { status: 'warning', message: 'Existing ZIP kept' };
    }
  }

  const bytes = await writeZip(envFile, zipFile, encrypt ? p.zipPassword : '');
  ctx.log('info', 'Created ' + zipFile + ' (' + bytes + ' bytes)' + (encrypt ? ', AES-256 encrypted' : ''));

  // Unencrypted ZIP still counts as success; just a note in the log.
  if (!encrypt) {
    ctx.log('info', 'Note: the ZIP is not password protected.');
    return { status: 'success', message: 'Created (no password)' };
  }
  return { status: 'success', message: 'Created (AES-256)' };
}

module.exports = { generateZip, zipTarget, writeZip };
