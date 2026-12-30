import { Outlet } from 'react-router-dom'
import { AgencyShell } from './shell'

/** Tout l'espace agence dans un seul fichier, téléchargé à la première ouverture. */
export const Shell = () => (
  <AgencyShell>
    <Outlet />
  </AgencyShell>
)
export * from './lists'
export { Client, Prospect } from './people'
export { Vente } from './deal'
export { Reglages, Compte } from './settings'
