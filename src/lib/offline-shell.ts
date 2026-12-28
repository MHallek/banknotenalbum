function shellLocation() {
  const scope = new URL('./', document.baseURI);
  return { scope, script: new URL('album-sw.js', scope).href };
}

type Release = { version: string; notes: readonly string[] };
type Candidate = Release & { worker: ServiceWorker; waiting: boolean };
let registration: ServiceWorkerRegistration | undefined;
let candidate: Candidate | undefined;
let scanId = 0;
let checkedAt = 0;
const subscribers = new Set<() => void>();
const seen = new WeakSet<ServiceWorker>();

export function subscribeToAppUpdate(notify: () => void) {
  subscribers.add(notify);
  return () => { subscribers.delete(notify); };
}
export function appUpdateRelease(): Release | undefined { return candidate; }

function workerRelease(worker: ServiceWorker) {
  return new Promise<Release | undefined>(resolve => {
    const channel = new MessageChannel();
    const finish = (release?: Release) => {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(release);
    };
    const timer = window.setTimeout(finish, 2500);
    channel.port1.onmessage = ({ data }) => {
      const version = typeof data === 'string' ? data : data?.version;
      if (typeof version !== 'string' || !/^[a-f0-9]{24}$/.test(version)) { finish(); return; }
      const notes: string[] = Array.isArray(data?.notes)
        ? data.notes.filter((line: unknown): line is string => typeof line === 'string' && line.length <= 180).slice(0, 5)
        : [];
      finish({ version, notes });
    };
    try { worker.postMessage({ type: 'banknote:release', includeNotes: true }, [channel.port2]); }
    catch { channel.port2.close(); finish(); }
  });
}

async function scanForUpdate() {
  if (!registration) return;
  const seq = ++scanId;
  const current = document.querySelector<HTMLMetaElement>('meta[name="banknote-release"]')?.content;
  const workers = navigator.serviceWorker;
  const waiting = registration.waiting;
  const controller = workers.controller;
  const validWaiting = Boolean(waiting?.state === 'installed' && registration.active);
  const worker = validWaiting ? waiting : controller;
  const release = current && worker && worker.scriptURL === shellLocation().script ? await workerRelease(worker) : undefined;
  if (seq !== scanId) return;
  if (waiting !== registration.waiting || controller !== workers.controller) {
    void scanForUpdate(); return;
  }
  const next = release && release.version !== current && worker && worker.state !== 'redundant'
    ? { ...release, worker, waiting: validWaiting } : undefined;
  if (next?.version === candidate?.version && next?.worker === candidate?.worker && next?.waiting === candidate?.waiting) return;
  candidate = next;
  subscribers.forEach(notify => notify());
}

function watchInstalling() {
  const worker = registration?.installing;
  if (!worker || seen.has(worker)) return;
  seen.add(worker);
  worker.addEventListener('statechange', () => void scanForUpdate());
}

function checkOnline() {
  if (!registration || document.hidden || !navigator.onLine || Date.now() - checkedAt < 30_000) return;
  checkedAt = Date.now();
  void registration.update().catch(() => undefined).finally(() => { watchInstalling(); void scanForUpdate(); });
}

export function registerOfflineShell() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const { scope, script } = shellLocation();
  const workers = navigator.serviceWorker;
  void workers.register(script, { scope: scope.href, updateViaCache: 'none' }).then(reg => {
    registration = reg;
    reg.addEventListener('updatefound', watchInstalling);
    workers.addEventListener('controllerchange', () => void scanForUpdate());
    window.addEventListener('pageshow', checkOnline);
    window.addEventListener('online', () => { checkedAt = 0; checkOnline(); });
    document.addEventListener('visibilitychange', checkOnline);
    window.setInterval(checkOnline, 120_000);
    watchInstalling();
    void scanForUpdate();
    checkOnline();
  }).catch(() => undefined);
}

export async function activateAppUpdate(version: string) {
  const next = candidate, reg = registration;
  if (!next || !reg || next.version !== version) throw new Error('Die Update-Auswahl hat sich geändert. Versuch es noch einmal.');
  const workers = navigator.serviceWorker;
  if (!next.waiting && next.worker === workers.controller && next.worker.state === 'activated') return;
  try {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        window.clearTimeout(timer);
        workers.removeEventListener('controllerchange', ready);
        next.worker.removeEventListener('statechange', ready);
        if (error) reject(error); else resolve();
      };
      const ready = () => {
        if (workers.controller === next.worker && next.worker.state === 'activated') finish();
        else if (next.worker.state === 'redundant') finish(new Error('Die Update-Auswahl hat sich geändert. Versuch es noch einmal.'));
      };
      const timer = window.setTimeout(() => finish(new Error('Das Update konnte noch nicht aktiviert werden. Versuch es noch einmal.')), 12_000);
      workers.addEventListener('controllerchange', ready);
      next.worker.addEventListener('statechange', ready);
      if (next.worker === reg.waiting) {
        try { next.worker.postMessage({ type: 'banknote:activate', version }); }
        catch { finish(new Error('Das Update konnte nicht gestartet werden. Versuch es noch einmal.')); }
      } else if (next.worker !== reg.active && next.worker !== workers.controller) {
        finish(new Error('Die Update-Auswahl hat sich geändert. Versuch es noch einmal.'));
      }
      ready();
    });
  } finally { void scanForUpdate(); }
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
