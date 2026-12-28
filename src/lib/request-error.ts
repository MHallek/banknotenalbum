export class OfflineError extends Error {
  constructor() { super('Keine Internetverbindung.'); }
}

export class DataRequestError extends Error {
  readonly code?: string;
  constructor(readonly status: number | undefined, detail: unknown) {
    const message = detail && typeof detail === 'object' && 'message' in detail && typeof detail.message === 'string'
      ? detail.message : 'Der Server konnte die Anfrage nicht abschließen.';
    super(message);
    if (detail && typeof detail === 'object' && 'code' in detail && typeof detail.code === 'string') this.code = detail.code;
  }
}

export function networkFailure(value: unknown) {
  if (value instanceof OfflineError) return true;
  if (!value || typeof value !== 'object') return false;
  if ('status' in value && typeof value.status === 'number' && value.status >= 100) return false;
  if ('code' in value && typeof value.code === 'string' && value.code) return false;
  return 'message' in value && typeof value.message === 'string' &&
    /failed to fetch|networkerror|network request failed|load failed|fetch failed|network error/i.test(value.message);
}
