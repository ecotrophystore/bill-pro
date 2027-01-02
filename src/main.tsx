import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { listenForInstallPrompt, registerServiceWorker } from './services/pushService'

// Gemini now runs through the server; forget any key typed into this browser before.
try { ['VITE_GEMINI_API_KEY', 'GEMINI_API_KEY'].forEach((k) => localStorage.removeItem(k)); } catch { /* private mode */ }

listenForInstallPrompt();
void registerServiceWorker();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
} else {
  console.error("Root element not found");
}
