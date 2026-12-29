import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App, AppBoundary } from './App';
import { registerOfflineShell } from './lib/offline-shell';
import './styles.css';
import './Museum.css';
import './Collection.css';
import './AlbumDesign.css';

createRoot(document.getElementById('root')!).render(<HashRouter><AppBoundary><App /></AppBoundary></HashRouter>);
registerOfflineShell();
