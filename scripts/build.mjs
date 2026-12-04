import {readFile, readdir, lstat, mkdir, copyFile, rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';

export const files = JSON.parse(await readFile(new URL('../assets.json', import.meta.url), 'utf8'));
export async function inventory(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    assert(!entry.isSymbolicLink(), 'Symbolic links are not publishable');
    const name = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await inventory(path.join(directory, entry.name), name + '/'));
    else { assert(entry.isFile(), 'Only regular assets are publishable'); result.push(name); }
  }
  return result.sort();
}

assert.equal(new Set(files).size, files.length, 'Duplicate asset');
assert(files.every(name => /^[a-zA-Z0-9_.\/-]+$/.test(name) && !name.startsWith('/') && !name.split('/').includes('..')), 'Unsafe asset path');
assert.deepEqual(await inventory('public'), [...files].sort(), 'Update assets.json deliberately when adding or removing public files');
assert(!(await lstat('public')).isSymbolicLink());
await rm('dist', {recursive: true, force: true});
for (const name of files) {
  await mkdir(path.dirname(path.join('dist', name)), {recursive: true});
  await copyFile(path.join('public', name), path.join('dist', name));
}
console.log(`Built ${files.length} static assets; no network or runtime configuration.`);
