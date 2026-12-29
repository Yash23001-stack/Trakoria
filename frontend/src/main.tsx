import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { registerServiceWorker } from './pwa/registerServiceWorker'
import { startTheme } from './utils/theme'

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element not found');
}

startTheme();

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Only for built releases: during development it would only get in the way.
if (import.meta.env.PROD) void registerServiceWorker();
