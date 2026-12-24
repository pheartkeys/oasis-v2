import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { registerOasisServiceWorker } from './pwa/serviceWorkerRegistration';

void registerOasisServiceWorker();

const desktop = (window as Window & { oasisDesktop?: { platform?: string } }).oasisDesktop;
document.documentElement.classList.toggle('mac-desktop', desktop?.platform === 'darwin');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
