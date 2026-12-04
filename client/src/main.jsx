import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './shared/styles.css';
import './shared/startup.css';
import StartupScreen from './shared/StartupScreen.jsx';
import { initializeNativeAuth } from './features/auth/nativeAuthRuntime.js';
import { Capacitor } from '@capacitor/core';
import { registerServiceWorker } from './shared/pwa.js';

// Let Android reserve system bars and keyboard space around the WebView.
// Web browsers keep viewport-fit=cover and their existing safe-area CSS.
if (Capacitor.getPlatform() === 'android') {
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1.0');
}

// Cold-start code exchange finishes before AuthProvider reads the stored session.
const root = createRoot(document.getElementById('root'));
root.render(<StartupScreen />);
initializeNativeAuth().catch(() => {}).finally(() => {
root.render(
  <StrictMode>
    <App />
  </StrictMode>
);
});

// Web production builds only (HTTPS or local preview); never in the Android app or dev server.
registerServiceWorker({ prod: import.meta.env.PROD, native: Capacitor.isNativePlatform() });
