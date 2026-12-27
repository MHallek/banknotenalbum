// Nach Vite: Inhalt aller statischen Dateien bestimmt die Cache-Version.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
async function filesIn(dir, prefix = '') {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (rel === 'sw.js' || entry.name.startsWith('.')) continue;
    if (entry.isDirectory()) files.push(...await filesIn(new URL(entry.name + '/', dir), rel + '/'));
    else if (entry.isFile()) files.push(rel);
  }
  return files;
}

const files = (await filesIn(dist)).sort();
if (!files.includes('index.html') || !files.includes('manifest.webmanifest') || !files.some(file => file.endsWith('.js'))) {
  throw new Error('Der statische Vite-Build fehlt oder ist unvollständig.');
}
const template = await readFile(new URL('./sw-template.js', import.meta.url), 'utf8');
const hash = createHash('sha256').update(template);
for (const file of files) {
  hash.update(file).update('\0').update(createHash('sha256').update(await readFile(new URL(file, dist))).digest());
}
const output = template.replace('__BUILD_VERSION__', JSON.stringify(hash.digest('hex').slice(0, 20)))
  .replace('__PRECACHE_FILES__', JSON.stringify(files));
await writeFile(new URL('sw.js', dist), output);
console.log(`Offline-Cache: ${files.length} statische Dateien.`);
