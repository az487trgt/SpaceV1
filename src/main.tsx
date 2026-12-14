import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isSupabaseConfigured } from './services/supabase/client';
import './styles/tokens.css';
import './styles/global.css';

const root = ReactDOM.createRoot(document.getElementById('root')!);

// Production builds must never silently fall back to demo mode.
// Demo mode remains available in development only.
if (import.meta.env.PROD && !isSupabaseConfigured()) {
  root.render(
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#0e0f11',
      color: '#e8e6e1',
      fontFamily: 'Manrope, sans-serif',
      padding: 24,
      textAlign: 'center',
    }}>
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: 20, marginBottom: 12 }}>Configuration error</h1>
        <p style={{ color: '#9aa0a6', lineHeight: 1.6 }}>
          SPACE could not start because the Supabase backend is not configured
          for this build. Please reinstall or contact support.
        </p>
      </div>
    </div>
  );
} else {
  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
}
