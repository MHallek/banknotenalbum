import type { AlbumData } from './db';
import type { Photos } from './model';
import { browserProject } from './supabase';

const scope = `${browserProject}|${new URL('./', document.baseURI).pathname}`;
const binding = `banknote-copy:${scope}`;
export const offlineEvent = 'banknote:offline-data';
const dbName = `Banknotenalbum Offline ${scope}`;
const maxAge = 7 * 86_400_000;
export type OfflineCopy = { savedAt: number; album: AlbumData; photos: Photos[] };
export type Draft = { id: string; write: Record<string, unknown>; label: string; createdAt: number };
type Store = 'copy' | 'queue' | 'generation';
export type OfflineChange = { owner: string; clear: boolean };
const cache = new Map<string, Promise<OfflineCopy | undefined>>();
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(binding) : undefined;
export function offlineOwner() { try { return sessionStorage.getItem(binding) ?? ''; } catch { return ''; } }
export function forgetBinding() { try { sessionStorage.removeItem(binding); } catch { /* unavailable */ } }
function notify(change: OfflineChange) {
  cache.delete(change.owner);
  if (change.clear && offlineOwner() === change.owner) forgetBinding();
  window.dispatchEvent(new CustomEvent<OfflineChange>(offlineEvent, { detail: change }));
}
channel?.addEventListener('message', e => {
  if (typeof e.data?.owner === 'string' && typeof e.data.clear === 'boolean') notify(e.data);
});
export function bindOffline(owner: string) { try { sessionStorage.setItem(binding, owner); } catch { /* unavailable */ } }
function broadcast(owner: string, clear = false) {
  const change = { owner, clear };
  notify(change);
  channel?.postMessage(change);
}
let connection: Promise<IDBDatabase>|undefined;
function database() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve,reject) => {
    const request = indexedDB.open(dbName, 2);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Schließe andere Tabs mit einer älteren Album-Version und versuche es erneut.'));
    };
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore('copy'); request.result.createObjectStore('queue');
      }
      if (event.oldVersion < 2) request.result.createObjectStore('generation');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) { request.result.close(); return; }
      request.result.onversionchange = () => { request.result.close(); connection = undefined; cache.clear(); };
      resolve(request.result);
    };
  }).catch(err => { connection=undefined; throw err; });
  return connection;
}
async function stored<T>(store: Store, key: IDBValidKey) {
  const db = await database();
  return new Promise<T|undefined>((resolve,reject) => {
    const tx = db.transaction(store,'readonly');
    const req = tx.objectStore(store).get(key);
    tx.oncomplete = () => resolve(req.result as T|undefined); tx.onabort = () => reject(tx.error);
  });
}
async function transaction(stores: Store[], apply: (tx: IDBTransaction) => void) {
  const db = await database();
  return new Promise<void>((resolve,reject) => {
    const tx=db.transaction(stores,'readwrite');
    tx.oncomplete=()=>resolve(); tx.onabort=()=>reject(tx.error ?? new Error('Die lokale Speicherung wurde abgebrochen.'));
    try { apply(tx); } catch (err) { tx.abort(); reject(err); }
  });
}
export async function localCopy(owner: string, fresh = true) {
  if (!owner || owner!==offlineOwner()) return undefined;
  if (!cache.has(owner)) cache.set(owner,stored<OfflineCopy>('copy',owner).catch(err=>{ cache.delete(owner); throw err; }));
  const copy = await cache.get(owner);
  return owner===offlineOwner() && copy && (!fresh || Date.now()-copy.savedAt<maxAge) ? copy : undefined;
}
export async function localGeneration(owner: string) {
  return (await stored<number>('generation', owner)) ?? 0;
}
export async function saveLocalCopy(owner: string, copy: OfflineCopy, generation: number, signal?: AbortSignal) {
  if (owner !== offlineOwner() || signal?.aborted) throw new Error('Das Konto wurde gewechselt.');
  await transaction(['copy', 'generation'], tx => {
    const req = tx.objectStore('generation').get(owner);
    req.onsuccess = () => {
      if (owner !== offlineOwner() || signal?.aborted || (req.result ?? 0) !== generation) { tx.abort(); return; }
      tx.objectStore('copy').put(copy, owner);
    };
  });
  broadcast(owner);
}
export async function queued(owner: string) {
  if (!owner || owner!==offlineOwner()) return [];
  const db=await database();
  const result=await new Promise<Draft[]>((resolve,reject)=>{
    const tx=db.transaction('queue','readonly');
    const req=tx.objectStore('queue').getAll(IDBKeyRange.bound([owner,''],[owner,'\uffff']));
    tx.oncomplete=()=>resolve(req.result as Draft[]); tx.onabort=()=>reject(tx.error);
  });
  return owner===offlineOwner() ? result.sort((a,b)=>a.createdAt-b.createdAt) : [];
}
export async function enqueueDraft(owner: string, draft: Draft, generation: number) {
  if (owner !== offlineOwner()) throw new Error('Das Konto wurde gewechselt.');
  await transaction(['copy', 'queue', 'generation'], tx => {
    const state = tx.objectStore('generation').get(owner);
    state.onsuccess = () => {
      if ((state.result ?? 0) !== generation) { tx.abort(); return; }
      const req = tx.objectStore('copy').getKey(owner);
      req.onsuccess = () => {
        if (!req.result || owner !== offlineOwner()) tx.abort();
        else tx.objectStore('queue').add(draft, [owner, draft.id]);
      };
    };
  });
  broadcast(owner);
}
export async function removeDraft(owner:string,id:string) {
  await transaction(['queue'],tx=>tx.objectStore('queue').delete([owner,id])); broadcast(owner);
}
export async function removeLocal(owner: string) {
  if (!owner || typeof indexedDB === 'undefined') return;
  await transaction(['copy', 'queue', 'generation'], tx => {
    const state = tx.objectStore('generation');
    const req = state.get(owner);
    req.onsuccess = () => state.put((req.result ?? 0) + 1, owner);
    tx.objectStore('copy').delete(owner);
    tx.objectStore('queue').delete(IDBKeyRange.bound([owner, ''], [owner, '\uffff']));
  });
  broadcast(owner, true);
}
