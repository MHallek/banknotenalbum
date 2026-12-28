function shellLocation() {
  const scope = new URL('./', document.baseURI);
  return { scope, script: new URL('album-sw.js', scope).href };
}

export function registerOfflineShell() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const { scope, script } = shellLocation();
  void navigator.serviceWorker.register(script, { scope: scope.href, updateViaCache: 'none' }).catch(() => undefined);
}

export async function waitForOfflineShell() {
  if (!('serviceWorker' in navigator)) throw new Error('Dieser Browser unterstützt keinen Offline-Start.');
  const workers = navigator.serviceWorker;
  const { script } = shellLocation();
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  if (!entry) throw new Error('Die Offline-App ist noch nicht bereit. Öffne die veröffentlichte App online.');
  await new Promise<void>((resolve, reject) => {
    let port: MessagePort | undefined;
    const check = () => {
      port?.close();
      if (workers.controller?.scriptURL !== script) return;
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = message => { if (message.data === true) { cleanup(); resolve(); } };
      workers.controller.postMessage({ type: 'banknote:offline-ready', entry }, [channel.port2]);
    };
    const cleanup = () => {
      window.clearTimeout(timer); port?.close(); workers.removeEventListener('controllerchange', check);
    };
    const timer = window.setTimeout(() => {
      cleanup(); reject(new Error('Die Offline-App ist noch nicht bereit. Schließe andere Album-Tabs und öffne sie erneut online.'));
    }, 5000);
    workers.addEventListener('controllerchange', check);
    check();
  });
}
