import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// F32: installable app + offline reads (public/sw.js). Push alerts reuse the same worker.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
