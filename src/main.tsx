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

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
