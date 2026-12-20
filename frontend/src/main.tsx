import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { BrowserRouter } from 'react-router-dom'
import { SettingsProvider } from './contexts/SettingsContext'
import fallbackLogo from '../assits/Logo.png'
import { API_URL } from './config'

// Set favicon immediately to the project's asset logo (assits/Logo.png)
if (typeof document !== 'undefined') {
  try {
    const link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (link) link.href = fallbackLogo;
  } catch (e) {
    // ignore
  }
}

// Toutes les requêtes vers l'API : jeton + cookies, et gestion de l'abonnement.
if (typeof window !== 'undefined') {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const isApi = url.startsWith(API_URL) || url.startsWith('/api');
    if (!isApi) return originalFetch(input, init);

    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    const token = localStorage.getItem('token');
    if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);

    const res = await originalFetch(input, { ...init, headers, credentials: 'include' });

    if (res.status === 402 && !window.location.pathname.startsWith('/login')) {
      const data = await res.clone().json().catch(() => ({}));
      alert(data?.error || 'Votre abonnement a expiré. Contactez le support Cabinto.');
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return res;
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </BrowserRouter>
  </StrictMode>,
)
