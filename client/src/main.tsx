import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { BAI } from './constants/bailio-tokens'
import { recoverOnce, reportError } from './lib/recover'
// Polices servies par le site lui-même : aucune requête vers Google (adresse IP des visiteurs).
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import './styles.css'

// Couleurs et polices du design system, disponibles dans la feuille de style.
for (const [k, v] of Object.entries(BAI)) if (typeof v === 'string') document.documentElement.style.setProperty(`--${k}`, v)

// Un ancien service worker (version précédente du site) peut encore servir de vieux fichiers : on le désinstalle.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      if (!regs.length) return
      return Promise.all(regs.map((r) => r.unregister())).then(() => (window.caches ? caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))) : undefined))
    })
    .catch(() => undefined)
}

window.addEventListener('error', (e) => reportError(e.error ?? e.message, 'window'))
window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'promise'))

createRoot(document.getElementById('root')!, {
  // Erreur hors de toute page : sans cela React viderait l'écran. On recharge une fois.
  onUncaughtError: (error) => {
    reportError(error, 'racine')
    recoverOnce()
  },
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
