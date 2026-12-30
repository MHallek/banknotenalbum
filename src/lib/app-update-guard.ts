// Short-lived writes must outlive the component that starts them.
let operations = 0;
const listeners = new Set<() => void>();

export function subscribeToUpdateBlock(change: () => void) {
  listeners.add(change);
  return () => { listeners.delete(change); };
}

export async function withAppUpdateBlock<T>(work: () => Promise<T>): Promise<T> {
  operations += 1;
  listeners.forEach(change => change());
  try { return await work(); }
  finally {
    operations -= 1;
    listeners.forEach(change => change());
  }
}

export function updateBlocked() {
  return operations > 0 || Boolean(document.querySelector(
    'dialog[open]:not([data-app-update-required]), [data-app-update-block]',
  ));
}

export function appUpdateModalOpen() {
  return Boolean(document.querySelector('dialog[data-app-update-required][open]'));
}

// Detect blockers added/removed by React, native dialogs, print and active gestures.
// Finishing a save must surface the offer without requiring another navigation.
export function watchUpdateIdle(change: (idle: boolean) => void) {
  const pointers = new Set<number>();
  let printing = false;
  let quietAfter = 0;
  let timer = 0;
  let frame = 0;
  function refresh() {
    window.clearTimeout(timer);
    const remaining = quietAfter - performance.now();
    change(!document.hidden && !printing && !pointers.size && remaining <= 0 && !updateBlocked());
    if (remaining > 0) timer = window.setTimeout(refresh, Math.ceil(remaining) + 8);
  }
  function sync() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; refresh(); });
  }
  function quiet(event: Event) {
    if (appUpdateModalOpen() || (event.target instanceof Element && event.target.closest('[data-app-update-ui]'))) return;
    quietAfter = performance.now() + 450;
    sync();
  }
  function pointerDown(event: PointerEvent) {
    if (appUpdateModalOpen() || (event.target instanceof Element && event.target.closest('[data-app-update-ui]'))) return;
    pointers.add(event.pointerId);
    quiet(event);
  }
  function pointerEnd(event: PointerEvent) { if (pointers.delete(event.pointerId)) quiet(event); }
  function visibility() { if (document.hidden) pointers.clear(); refresh(); }
  function blur() { pointers.clear(); refresh(); }
  function beforePrint() { printing = true; refresh(); }
  function afterPrint() { printing = false; refresh(); }
  const observer = new MutationObserver(sync);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'data-app-update-block'] });
  const unsubscribe = subscribeToUpdateBlock(refresh);
  document.addEventListener('visibilitychange', visibility);
  document.addEventListener('input', quiet, true);
  document.addEventListener('scroll', quiet, { capture: true, passive: true });
  window.addEventListener('pointerdown', pointerDown, true);
  window.addEventListener('pointerup', pointerEnd, true);
  window.addEventListener('pointercancel', pointerEnd, true);
  window.addEventListener('blur', blur);
  window.addEventListener('beforeprint', beforePrint);
  window.addEventListener('afterprint', afterPrint);
  refresh();
  return () => {
    observer.disconnect(); unsubscribe(); window.clearTimeout(timer); cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', visibility);
    document.removeEventListener('input', quiet, true);
    document.removeEventListener('scroll', quiet, true);
    window.removeEventListener('pointerdown', pointerDown, true);
    window.removeEventListener('pointerup', pointerEnd, true);
    window.removeEventListener('pointercancel', pointerEnd, true);
    window.removeEventListener('blur', blur);
    window.removeEventListener('beforeprint', beforePrint);
    window.removeEventListener('afterprint', afterPrint);
  };
}
