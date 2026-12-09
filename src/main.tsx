import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { installPageErrorHandlers } from './errorReporting'
import './errorsApi'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/jetbrains-mono'
import './index.css'
import './features.css'
import './theme.css'
import './polish.css'

installPageErrorHandlers()

// Store the app on the device so judges can still open it when the wifi is down (public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => undefined) })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
