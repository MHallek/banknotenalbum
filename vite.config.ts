import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { appShellWorker } from './src/lib/app-shell-sw';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), {
    name: 'banknote-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'",
    } }],
  }, {
    name: 'banknote-offline-shell',
    apply: 'build',
    generateBundle: { order:'post', handler(_options,bundle) {
      const files=Object.keys(bundle).filter(name=>name==='index.html'||name.startsWith('assets/')).sort();
      const html=bundle['index.html'];
      const alphabet=files.join('|')+(html?.type==='asset'?String(html.source):'');
      let hash=2166136261;
      for (let i=0;i<alphabet.length;i++) hash=Math.imul(hash^alphabet.charCodeAt(i),16777619);
      this.emitFile({type:'asset',fileName:'album-sw.js',source:appShellWorker(files,(hash>>>0).toString(36))});
    } },
  }],
});
