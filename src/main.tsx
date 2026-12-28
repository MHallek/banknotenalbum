import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App, AppBoundary } from './App';
import './styles.css';
import './Museum.css';
import './Collection.css';

createRoot(document.getElementById('root')!).render(<HashRouter><AppBoundary><App /></AppBoundary></HashRouter>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const base=new URL('./',document.baseURI);
  void navigator.serviceWorker.register(new URL('album-sw.js',base),{scope:base.href,updateViaCache:'none'}).catch(()=>undefined);
}
