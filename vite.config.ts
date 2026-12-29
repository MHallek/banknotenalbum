import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { offlineShell } from './scripts/app-shell.mjs';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', 'VITE_SUPABASE_');
  if (command === 'build') {
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(env.VITE_SUPABASE_URL?.trim() ?? '') ||
        !/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '') ||
        env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() === 'sb_publishable_DEIN_KEY' ||
        env.VITE_SUPABASE_URL?.trim().toLowerCase().includes('dein-projekt.supabase.co')) {
      throw new Error('Für den Build fehlen eine gültige VITE_SUPABASE_URL und/oder ein VITE_SUPABASE_PUBLISHABLE_KEY. Siehe BETRIEB.txt.');
    }
  }
  return {
    base: './',
    plugins: [react(), tailwindcss(), {
      name: 'banknote-csp',
      apply: 'build',
      transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'",
      } }],
    }, offlineShell({
      projectUrl: env.VITE_SUPABASE_URL?.trim(),
      publishableKey: env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim(),
    })],
  };
});
