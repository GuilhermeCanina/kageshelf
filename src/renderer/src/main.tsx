import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { APP_VERSION } from './lib/format'
import { createWebApi } from './lib/webApi'

// The desktop preload provides window.kageShelf; in a browser the server does.
if (!window.kageShelf) {
  window.kageShelf = createWebApi()
  document.documentElement.dataset.mode = 'web'
}

// The page title becomes the window title, so keep the version in it.
document.title = `KageShelf ${APP_VERSION}`

/** Shows a recoverable message instead of a blank window if rendering fails. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="fatal-error" role="alert">
        <h1>Algo deu errado na interface</h1>
        <p>Este erro não altera seus arquivos. O histórico de execuções continua salvo e pode ser consultado após recarregar.</p>
        <pre>{this.state.error.message}</pre>
        <button className="button button-primary" onClick={() => window.location.reload()}>Recarregar interface</button>
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
