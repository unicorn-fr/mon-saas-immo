import cron from 'node-cron'
import { createApp } from './app.js'
import { env } from './env.js'
import { purgeOldVisits } from './routes/visits.js'
import { purgeTrash } from './services/trash.js'
import { runAgencyDaily } from './services/agency.js'
import { purgeAfterLease, purgeOldCandidates, purgeDocsAfterLease, purgeWithoutLease } from './services/retention.js'

const app = createApp()
app.listen(env.PORT, () => console.info(`[bailio] API prête sur le port ${env.PORT}`))

// Tous les jours à 8 h (heure de Paris).
cron.schedule('0 8 * * *', () => {
  // Agence : comptes rendus au vendeur (J+14, 28, 60, 90), espaces d'essai abandonnés.
  runAgencyDaily().catch((err) => console.error('[agence]', err))
  // Ancien Bailio (location) : plus aucun envoi, seulement les effacements promis.
  // Candidatures de plus de trois mois : effacées.
  purgeOldCandidates().catch((err) => console.error('[candidatures]', err))
  // Corbeille : éléments supprimés depuis plus de 30 jours, effacés pour de bon.
  purgeTrash().catch((err) => console.error('[corbeille]', err))
  // Fin de location (référentiel CNIL) : justificatifs, informations inutiles et photo de signature effacés après 3 ans.
  purgeAfterLease().catch((err) => console.error('[conservation]', err))
  purgeWithoutLease().catch((err) => console.error('[conservation sans bail]', err))
  purgeDocsAfterLease().catch((err) => console.error('[justificatifs après le bail]', err))
  // Mesure d'audience : compteurs de plus de 13 mois effacés.
  purgeOldVisits().catch((err) => console.error('[audience]', err))
}, { timezone: 'Europe/Paris' })
