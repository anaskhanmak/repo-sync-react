// Step: TOKEN Replacement in .env and .env.example.
// .env.example gets either the same real token or a placeholder (env.exampleUsesRealToken).
// Other variables, file encoding (UTF-8 / UTF-8 BOM / UTF-16) and line endings are preserved.
// The real token is never written to logs.

const fs = require('fs');
const path = require('path');

function readText(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] === 0xff && buf[1] === 0xfe) {
    return { encoding: 'utf16le', bom: true, text: buf.slice(2).toString('utf16le') };
  }
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { encoding: 'utf8', bom: true, text: buf.slice(3).toString('utf8') };
  }
  return { encoding: 'utf8', bom: false, text: buf.toString('utf8') };
}

function writeText(file, info, text) {
  let body = Buffer.from(text, info.encoding);
  if (info.bom) {
    const bom = info.encoding === 'utf16le' ? Buffer.from([0xff, 0xfe]) : Buffer.from([0xef, 0xbb, 0xbf]);
    body = Buffer.concat([bom, body]);
  }
  const tmp = file + '.reposync-tmp';
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Set KEY=value in .env text. Returns { text, replaced }.
function setEnvValue(text, key, value) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const pattern = new RegExp('^([ \\t]*(?:export[ \\t]+)?' + escapeRegex(key) + '[ \\t]*=[ \\t]*)(.*)$', 'gm');
  let replaced = false;

  // A function is used as the replacement so "$" characters in the token are kept as-is.
  const newText = text.replace(pattern, (match, prefix, oldValue) => {
    replaced = true;
    const quote = oldValue.startsWith('"') ? '"' : oldValue.startsWith("'") ? "'" : '';
    return prefix + quote + value + quote;
  });

  if (replaced) return { text: newText, replaced: true };

  // Key not found: add it at the end.
  let result = text;
  if (result.length > 0 && !result.endsWith('\n')) result += eol;
  result += key + '=' + value + eol;
  return { text: result, replaced: false };
}

function hasKey(text, key) {
  return new RegExp('^[ \\t]*(?:export[ \\t]+)?' + escapeRegex(key) + '[ \\t]*=', 'm').test(text);
}

async function updateEnvFiles(ctx) {
  const p = ctx.p;
  const key = (p.env.tokenKey || 'TOKEN').trim();
  const envFile = path.join(p.destPath, '.env');
  const exampleFile = path.join(p.destPath, '.env.example');
  const warnings = [];
  // Value for .env.example: the same real token, or the placeholder text.
  const exampleValue = p.env.exampleUsesRealToken ? p.token : (p.env.placeholder || 'your_token_here');
  const exampleLabel = p.env.exampleUsesRealToken ? 'the real token (value hidden)' : 'placeholder "' + exampleValue + '"';

  if (!p.token) {
    throw new Error('No token configured. Set a token on the project, on Project 1 (if inherited), or as the global default token.');
  }

  const envExists = fs.existsSync(envFile);

  // In a dry run the copy has not happened, so also look at the source files.
  if (ctx.dryRun) {
    const willExist = envExists || fs.existsSync(path.join(p.sourcePath, '.env'));
    if (willExist) ctx.log('info', '[Dry run] Would set ' + key + ' in .env (value hidden)');
    else if (p.env.createEnvIfMissing) ctx.log('info', '[Dry run] .env not found - would create it with ' + key);
    else ctx.log('warning', '[Dry run] .env not found - it would be skipped');

    if (p.env.updateExample) {
      const exampleWillExist = fs.existsSync(exampleFile) || fs.existsSync(path.join(p.sourcePath, '.env.example'));
      if (exampleWillExist) ctx.log('info', '[Dry run] Would set ' + key + ' in .env.example to ' + exampleLabel);
      else ctx.log('warning', '[Dry run] .env.example not found - it would be skipped');
    }
    ctx.state.envReady = willExist || p.env.createEnvIfMissing;
    return { status: 'success', message: 'Env files previewed' };
  }

  // .env
  if (envExists) {
    const info = readText(envFile);
    const result = setEnvValue(info.text, key, p.token);
    writeText(envFile, info, result.text);
    ctx.log('info', result.replaced
      ? key + ' updated in .env (value hidden)'
      : key + ' was not in .env, added it (value hidden)');
    ctx.state.envReady = true;
  } else if (p.env.createEnvIfMissing) {
    const eol = process.platform === 'win32' ? '\r\n' : '\n';
    fs.writeFileSync(envFile, key + '=' + p.token + eol, 'utf8');
    ctx.log('warning', '.env did not exist, created it with ' + key + ' (value hidden)');
    warnings.push('.env created');
    ctx.state.envReady = true;
  } else {
    ctx.log('warning', '.env not found in destination - skipped. ZIP will not be generated.');
    warnings.push('.env missing');
    ctx.state.envReady = false;
  }

  // .env.example
  if (p.env.updateExample) {
    if (fs.existsSync(exampleFile)) {
      const info = readText(exampleFile);
      const result = setEnvValue(info.text, key, exampleValue);
      writeText(exampleFile, info, result.text);
      ctx.log('info', key + ' in .env.example set to ' + exampleLabel);
      if (p.env.exampleUsesRealToken) {
        ctx.log('warning', '.env.example now contains the real token and WILL be committed and pushed to Git.');
      }
    } else {
      ctx.log('warning', '.env.example not found in destination - skipped.');
      warnings.push('.env.example missing');
    }
  }

  if (warnings.length) return { status: 'warning', message: warnings.join(', ') };
  return { status: 'success', message: 'Token updated' };
}

module.exports = { updateEnvFiles, setEnvValue, hasKey, readText, writeText };
