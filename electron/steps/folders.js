// Step 1: Folder Validation

const fs = require('fs');
const path = require('path');

function isDirectory(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch (err) {
    return false;
  }
}

// True if "child" is the same as or inside "parent" (case-insensitive on Windows).
function isInside(child, parent) {
  const relative = path.relative(parent.toLowerCase(), child.toLowerCase());
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function validateFolders(ctx) {
  const { sourcePath, destPath } = ctx.p;

  if (!sourcePath) throw new Error('Source folder is not set.');
  if (!destPath) throw new Error('Destination folder is not set.');
  if (!isDirectory(sourcePath)) throw new Error('Source folder does not exist: ' + sourcePath);
  if (!isDirectory(destPath)) throw new Error('Destination folder does not exist: ' + destPath);

  const src = path.resolve(sourcePath);
  const dst = path.resolve(destPath);
  if (isInside(dst, src) || isInside(src, dst)) {
    throw new Error('Source and destination must be separate folders (one cannot be inside the other).');
  }

  ctx.log('info', 'Source: ' + src);
  ctx.log('info', 'Destination: ' + dst);
  return { status: 'success', message: 'Folders are valid' };
}

module.exports = { validateFolders, isDirectory };
