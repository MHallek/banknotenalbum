export type ReleaseEntry = { id: number; title: string; notes: readonly string[] };
export type Release = { version: string; notes: readonly string[]; history?: readonly ReleaseEntry[] };
export type ReleaseChanges = { version: string; entries: readonly ReleaseEntry[]; notes: readonly string[] };
type Ledger = { through: number; offered: string[] };
const versionPattern = /^[a-f0-9]{24}$/;
function root() { return new URL('./', document.baseURI); }
function key() { return `banknotenalbum:release-notes:${root().href}`; }
function ids(input: unknown) {
  return Array.isArray(input) ? input.filter((v: unknown): v is string => typeof v === 'string' && versionPattern.test(v)).slice(-32) : [];
}
export function noteLines(input: unknown): string[] {
  return Array.isArray(input) ? input.filter((line: unknown): line is string => typeof line === 'string' && !!line.trim() && line.length <= 180).slice(0, 5) : [];
}
export function releaseHistory(input: unknown): ReleaseEntry[] | undefined {
  if (!Array.isArray(input) || !input.length || input.length > 1000) return;
  const history: ReleaseEntry[] = [];
  for (const item of input) {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= (history.at(-1)?.id ?? 0) || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 100) return;
    const notes = noteLines(item.notes);
    if (!notes.length || notes.length !== item.notes.length) return;
    history.push({ id: item.id, title: item.title, notes });
  }
  return history;
}
let temporary: Ledger = { through: 0, offered: [] };
function ledger(): Ledger {
  try {
    const state = JSON.parse(localStorage.getItem(key() + ':history') ?? 'null');
    return { through: Math.max(temporary.through, Number.isSafeInteger(state?.through) && state.through > 0 ? state.through : 0), offered: [...new Set([...ids(state?.offered), ...temporary.offered])].slice(-32) };
  } catch { return temporary; }
}
function legacy(): { visited: string[]; offered: string[] } {
  try {
    const state = JSON.parse(localStorage.getItem(key()) ?? 'null');
    return { visited: ids(state?.visited), offered: ids(state?.offered) };
  } catch { return { visited: [], offered: [] }; }
}
function save(state: Ledger) {
  temporary = state;
  try { localStorage.setItem(key() + ':history', JSON.stringify(state)); } catch { /* Once per document if storage is blocked. */ }
}
async function serialize<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request(key() + ':history', work) : Promise.resolve().then(work);
}
function meta<T>(value: string | undefined, parse: (input: unknown) => T): T | undefined {
  if (!value) return;
  try { return parse(JSON.parse(decodeURIComponent(value))); } catch { return; }
}
function current(): Release | undefined {
  const version = document.querySelector<HTMLMetaElement>('meta[name="banknote-release"]')?.content;
  if (!version || !versionPattern.test(version)) return;
  return {
    version,
    notes: meta(document.querySelector<HTMLMetaElement>('meta[name="banknote-release-notes"]')?.content, noteLines) ?? [],
    history: meta(document.querySelector<HTMLMetaElement>('meta[name="banknote-release-history"]')?.content, releaseHistory),
  };
}
function delta(release: Release, through: number): ReleaseChanges | undefined {
  const entries = (release.history ?? []).filter(entry => entry.id > through);
  const notes = release.history?.length ? [] : release.notes;
  if (entries.length || notes.length) return { version: release.version, entries, notes };
}
export function pendingReleaseNotes(release: Release | undefined) {
  if (!release) return;
  return delta(release, ledger().through || current()?.history?.at(-1)?.id || 0);
}

// For browsers migrating from the old updater only: a completed earlier cached
// shell (or the old visit ledger) distinguishes an upgrade from a fresh launch.
async function cachedPrevious(version: string): Promise<Release | undefined> {
  if (!('caches' in window)) return;
  const scope = root().href, prefix = `banknotenalbum-shell:${scope}:`;
  const names = (await caches.keys()).filter(name => name.startsWith(prefix) && /^[a-f0-9]{24}-[a-f0-9]{12}$/.test(name.slice(prefix.length)));
  const running = names.map(name => name.slice(prefix.length, prefix.length + 24)).lastIndexOf(version);
  for (const name of names.slice(0, Math.max(0, running)).reverse()) {
    const older = name.slice(prefix.length, prefix.length + 24);
    if (older === version) continue;
    const html = await caches.match(new URL('index.html', scope).href, { cacheName: name });
    if (!html?.ok) continue;
    const source = await html.text();
    if (source.includes(`<meta name="banknote-release" content="${older}">`)) {
      const notes = meta(source.match(/<meta name="banknote-release-notes" content="([^"]*)">/)?.[1], noteLines) ?? [];
      const history = meta(source.match(/<meta name="banknote-release-history" content="([^"]*)">/)?.[1], releaseHistory);
      return { version: older, notes, history };
    }
  }
}

// Claim an installed release only when the banner can actually be shown.
// The numbered watermark is shared with the pre-update banner and survives rebuilds.
export function launchedReleaseNotes(canShow: () => boolean = () => true) {
  return serialize(async () => {
    const release = current(), latest = release?.history?.at(-1)?.id;
    if (!release || !latest || !canShow() || ledger().through >= latest) return;
    const old = legacy();
    const cached = ledger().through ? undefined : await cachedPrevious(release.version).catch(() => undefined);
    if (!canShow()) return;
    const state = ledger();
    if (state.through >= latest) return;
    let through = state.through;
    if (!through && cached) {
      if (old.visited.includes(cached.version) || old.offered.includes(cached.version)) through = cached.history?.at(-1)?.id ?? 0;
      if (!through && old.offered.includes(cached.version) && cached.notes.length) {
        through = release.history?.find(entry => JSON.stringify(entry.notes) === JSON.stringify(cached.notes))?.id ?? 0;
      }
    }
    const upgraded = state.through > 0 || !!cached || old.visited.some(version => version !== release.version);
    save({ ...state, through: latest });
    if (!upgraded) return;
    const changes = delta(release, through);
    if (!changes || (!old.offered.includes(release.version) && !state.offered.includes(release.version))) return changes;
    // Legacy screens that recorded only a build hash could show only the newest entry.
    const entries = changes.entries.filter(entry => entry.id !== latest);
    return entries.length ? { ...changes, entries } : undefined;
  }).catch(() => undefined);
}
export function mergeReleaseChanges(first: ReleaseChanges | undefined, next: ReleaseChanges | undefined) {
  if (!first || !next) return next ?? first;
  const entries = [...new Map([...first.entries, ...next.entries].map(entry => [entry.id, entry])).values()].sort((a, b) => a.id - b.id);
  const contained = new Set(entries.flatMap(entry => entry.notes));
  const notes = [...new Set([...first.notes, ...next.notes])].filter(note => !contained.has(note));
  return { version: next.version, entries, notes };
}
export function markReleaseNotesOffered(version: string, through = 0) {
  if (!versionPattern.test(version)) return Promise.resolve();
  return serialize(async () => {
    const state = ledger();
    if (!state.offered.includes(version) || through > state.through) {
      save({ through: Math.max(through, state.through), offered: [...state.offered.filter(v => v !== version), version].slice(-32) });
    }
  }).catch(() => undefined);
}
