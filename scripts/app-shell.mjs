import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const publicFiles = ['manifest.webmanifest', 'icons/album-192.png', 'icons/album-512.png', 'icons/album-maskable.png'];

export function offlineShell() {
  let publicDir;
  return {
    name: 'banknote-offline-shell',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir; },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const html = bundle['index.html'];
        if (html?.type !== 'asset') this.error('index.html fehlt im App-Build.');
        const assets = Object.keys(bundle).filter(name => name.startsWith('assets/')).sort();
        const revision = createHash('sha256').update(assets.join('|')).update(html.source);
        for (const name of publicFiles) revision.update(name).update(readFileSync(join(publicDir, name)));
        this.emitFile({ type: 'asset', fileName: 'album-sw.js',
          source: appShellWorker(['index.html', ...publicFiles, ...assets], revision.digest('hex').slice(0, 24)) });
      },
    },
  };
}

// Build-time-only generator. No authenticated request or album photo goes in CacheStorage.
function appShellWorker(paths, revision) {
  return `
const urls = ${JSON.stringify(paths)}.map(path => new URL(path,self.registration.scope).href);
const index = new URL('index.html',self.registration.scope).href;
const files = new Set(urls);
const prefix = 'banknotenalbum-shell:'+self.registration.scope+':';
const name = prefix+${JSON.stringify(revision)};
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(name);
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload',credentials:'omit'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==name).map(key=>caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  const {type,entry} = event.data ?? {};
  const port = event.ports[0];
  if (type!=='banknote:offline-ready' || !port || !files.has(entry)) return;
  event.waitUntil((async()=>{
    const cache=await caches.open(name);
    port.postMessage(Boolean(await cache.match(index) && await cache.match(entry)));
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if (request.method!=='GET'||request.headers.has('authorization') || url.origin!==self.location.origin) return;
  if (request.mode==='navigate' && (url.href.split('?')[0]===self.registration.scope || url.href.split('?')[0]===index)) {
    // One active worker serves one coherent app shell until the next worker takes over.
    event.respondWith((async()=>await (await caches.open(name)).match(index)??fetch(request))());
  } else if (files.has(request.url)) {
    event.respondWith((async()=>await (await caches.open(name)).match(request.url)??fetch(request))());
  }
});`;
}
