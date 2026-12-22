import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installErrorReporting } from './errorReporting';

installErrorReporting();

// Standalone pages; kept out of the game bundle.
const AdminPage = lazy(() => import('./components/AdminPage'));
const PrivacyPage = lazy(() => import('./components/PrivacyPage'));
const MapEditorPage = lazy(() => import('./components/MapEditorPage'));
const route = window.location.pathname.replace(/\/$/, '');
const Page = route === '/admin' ? AdminPage : route === '/admin/maps' ? MapEditorPage : route === '/privacy' ? PrivacyPage : null;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {Page ? (
        <Suspense fallback={null}>
          <Page />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>
);
