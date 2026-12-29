import type { Plugin } from 'vite';

export function offlineShell(connection: {
  projectUrl: string | undefined;
  publishableKey: string | undefined;
}): Plugin;