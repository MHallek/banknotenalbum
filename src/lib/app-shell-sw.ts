// Build-time-only generator. No authenticated request or album photo goes in CacheStorage.
export function appShellWorker(bundleFiles: string[], revision: string) {
  const paths = [...new Set(['index.html','manifest.webmanifest','icons/album-192.png','icons/album-512.png','icons/album-maskable.png',...bundleFiles])];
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
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if (request.method!=='GET'||request.headers.has('authorization') || url.origin!==self.location.origin) return;
  if (request.mode==='navigate' && (url.href.split('?')[0]===self.registration.scope || url.href.split('?')[0]===index)) {
    event.respondWith(fetch(request).catch(async()=>await (await caches.open(name)).match(index)??Response.error()));
  } else if (files.has(request.url)) {
    event.respondWith((async()=>await (await caches.open(name)).match(request.url)??fetch(request))());
  }
});`;
}
