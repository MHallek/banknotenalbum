import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App, AppBoundary } from './App';
import './styles.css';
import './Museum.css';

createRoot(document.getElementById('root')!).render(<HashRouter><AppBoundary><App /></AppBoundary></HashRouter>);
