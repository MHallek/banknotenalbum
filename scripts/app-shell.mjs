import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const publicFiles = ['manifest.webmanifest', 'icons/album-192.png', 'icons/album-512.png', 'icons/album-maskable.png'];
const hash = (content, encoding = 'hex') => createHash('sha256').update(content).digest(encoding);

// Keep this file in release order. Append new entries; do not renumber older entries.
export function parseReleaseHistory(text) {
  const history = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const header = /^## ([1-9]\d*) \| (.{1,100})$/.exec(line);
    if (header) {
      const id = Number(header[1]);
      if (!Number.isSafeInteger(id) || id <= (history.at(-1)?.id ?? 0) || history.length >= 1000) throw new Error('Release-Nummern müssen eindeutig und aufsteigend sein.');
      history.push({ id, title: header[2], notes: [] });
    } else {
      const entry = history.at(-1);
      if (!entry || line.startsWith('##') || line.length > 180 || entry.notes.length >= 5) throw new Error('Erwartet: „## NUMMER | Titel“ und maximal fünf Hinweise à 180 Zeichen pro Version.');
      entry.notes.push(line);
    }
  }
  if (history.some(entry => !entry.notes.length)) throw new Error('Jede Version braucht mindestens einen Änderungshinweis.');
  return history;
}

export function offlineShell() {
  let publicDir;
  let notesFile;
  return {
    name: 'banknote-offline-shell',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir;
      notesFile = join(config.root, 'UPDATE-HINWEISE.txt'); },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const html = bundle['index.html'];
        if (html?.type !== 'asset') this.error('index.html fehlt im App-Build.');
        const source = Buffer.from(html.source).toString('utf8');
        if (!source.includes('</head>')) this.error('index.html hat keinen schließenden head-Tag.');
        const entries = Object.keys(bundle).filter(name => name.startsWith('assets/')).sort().map(name => {
          const file = bundle[name];
          return [name, hash(file.type === 'chunk' ? file.code : file.source, 'base64')];
        });
        for (const name of publicFiles) entries.push([name, hash(readFileSync(join(publicDir, name)), 'base64')]);
        let history;
        try { history = parseReleaseHistory(readFileSync(notesFile, 'utf8')); }
        catch (error) { this.error(`UPDATE-HINWEISE.txt: ${error.message}`); }
        const notes = history.at(-1)?.notes ?? [];
        const release = hash(JSON.stringify([source, entries, history])).slice(0, 24);
        const notesMeta = notes.length ? `  <meta name="banknote-release-notes" content="${encodeURIComponent(JSON.stringify(notes))}">\n` : '';
        const historyMeta = history.length ? `  <meta name="banknote-release-history" content="${encodeURIComponent(JSON.stringify(history))}">\n` : '';
        html.source = source.replace('</head>', `  <meta name="banknote-release" content="${release}">\n${notesMeta}${historyMeta}  </head>`);
        entries.unshift(['index.html', hash(html.source, 'base64')]);
        const cacheRevision = `${release}-${hash(appShellWorker.toString()).slice(0, 12)}`;
        this.emitFile({ type: 'asset', fileName: 'album-sw.js', source: appShellWorker(entries, release, cacheRevision, notes, history) });
      },
    },
  };
}

// Only release assets are cached here. The private offline copy and queue live separately in IndexedDB.
function appShellWorker(entries, release, cacheRevision, notes, history) {
  return `
const scope = self.registration.scope;
const release = ${JSON.stringify(release)};
const notes = ${JSON.stringify(notes)};
const history = ${JSON.stringify(history)};
const urls = ${JSON.stringify(entries)}.map(([path,digest]) => [new URL(path,scope).href,'sha256-'+digest]);
const index = new URL('index.html',scope).href;
const assetPath = new URL('assets/',scope).pathname;
const files = new Set(urls.map(([url]) => url));
const prefix = 'banknotenalbum-shell:'+scope+':';
const name = prefix+${JSON.stringify(cacheRevision)};
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache = await caches.open(name);
  try {
    // A CDN may briefly mix deployments. Fail the install if any delivered bytes differ.
    await cache.addAll(urls.map(([url,integrity]) => new Request(url,{cache:'reload',credentials:'omit',redirect:'error',integrity})));
  } catch (error) {
    // Leave the current release untouched, including on a rollback to a previously cached release.
    if (!(await cache.match(index))) await caches.delete(name);
    throw error;
  }
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  try {
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if (windows.filter(client => client.url.startsWith(scope)).length > 1) return;
    // Keep the recent shells, including the one that can still be rendering in the initiating tab.
    const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== name);
    await Promise.all(old.slice(0, Math.max(0,old.length-3)).map(key => caches.delete(key)));
  } catch { /* maintenance must not stop activation */ }
})()));
self.addEventListener('message',event=>{
  if (event.source?.type !== 'window' || !event.source.url.startsWith(scope)) return;
  const {type,entry,version} = event.data ?? {};
  const port = event.ports[0];
  if (type === 'banknote:release') {
    port?.postMessage(event.data.includeNotes === true ? (event.data.includeHistory === true ? { version: release, notes, history } : { version: release, notes }) : release);
    return;
  }
  if (type === 'banknote:activate' && version === release) {
    event.waitUntil(self.skipWaiting()); return;
  }
  if (type !== 'banknote:offline-ready' || !port || !files.has(entry)) return;
  event.waitUntil((async()=>{
    const cache = await caches.open(name);
    port.postMessage(Boolean(await cache.match(index) && await cache.match(entry)));
  })());
});
self.addEventListener('fetch',event=>{
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.headers.has('authorization') || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && (url.origin+url.pathname === scope || url.origin+url.pathname === index)) {
    // A controlled navigation always uses a coherent shell from the active release.
    event.respondWith((async()=>await caches.match(index,{cacheName:name}) ?? fetch(request))());
  } else if (files.has(request.url) || (!url.search && url.pathname.startsWith(assetPath))) {
    event.respondWith((async()=>{
      const current = await caches.match(request,{cacheName:name});
      if (current) return current;
      // After activation elsewhere, an old tab may still need an exact hashed lazy chunk.
      if (url.pathname.startsWith(assetPath) && !url.search) {
        for (const key of (await caches.keys()).reverse()) {
          if (key === name || !key.startsWith(prefix)) continue;
          const old = await caches.match(request,{cacheName:key});
          if (old) return old;
        }
      }
      return fetch(request);
    })());
  }
});`;
}
