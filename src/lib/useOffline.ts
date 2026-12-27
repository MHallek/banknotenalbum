import { useEffect, useState } from 'react';

type OfflineState = 'starting' | 'ready' | 'update' | 'failed' | 'dev';
export function useOffline() {
  const [state, setState] = useState<OfflineState>(import.meta.env.DEV ? 'dev' : 'starting');
  useEffect(() => {
    if (import.meta.env.DEV) return;
    if (!('serviceWorker' in navigator)) { setState('failed'); return; }
    const container = navigator.serviceWorker;
    const workerUrl = new URL(`${import.meta.env.BASE_URL}sw.js`, document.baseURI);
    let watching = true;
    let registration: ServiceWorkerRegistration | undefined;
    const observed = new Set<ServiceWorker>();
    const refresh = () => {
      if (!watching) return;
      const worker = registration?.installing;
      if (worker && !observed.has(worker)) { observed.add(worker); worker.addEventListener('statechange', refresh); }
      const controlled = container.controller?.scriptURL === workerUrl.href;
      if (controlled && registration?.waiting) setState('update');
      else if (controlled || registration?.active?.state === 'activated') setState('ready');
      else if (!worker && observed.size && [...observed].every(item => item.state === 'redundant')) setState('failed');
    };
    container.addEventListener('controllerchange', refresh);
    void container.register(workerUrl.href, { updateViaCache: 'none' }).then(reg => {
      if (!watching) return;
      registration = reg;
      registration.addEventListener('updatefound', refresh);
      refresh();
    }).catch(() => { if (watching) setState('failed'); });
    return () => {
      watching = false;
      container.removeEventListener('controllerchange', refresh);
      registration?.removeEventListener('updatefound', refresh);
      observed.forEach(worker => worker.removeEventListener('statechange', refresh));
    };
  }, []);
  return state;
}
