import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { emailMode } from './lib/email.js'
import { allowedOrigins, env } from './env.js'
import { errorHandler, HttpError } from './lib/http.js'
import { limitPerVisitor } from './lib/rateLimit.js'
import authRoutes from './routes/auth.js'
import accountRoutes from './routes/account.js'
import geoRoutes from './routes/geo.js'
import contactRequestRoutes from './routes/contact.js'
import agencyRoutes from './routes/agency.js'
import visitRoutes from './routes/visits.js'

export function createApp() {
  const app = express()
  app.set('trust proxy', 1)
  app.disable('x-powered-by')
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || allowedOrigins.has(origin) || (env.NODE_ENV !== 'production' && origin.startsWith('http://localhost'))),
      exposedHeaders: ['Content-Disposition'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  )
  // Signatures dessinées (images) : quelques centaines de Ko.
  app.use(express.json({ limit: '2mb' }))

  app.get('/health', (_req, res) => res.json({ ok: true, version: process.env.BAILIO_VERSION ?? 'dev', email: emailMode() }))
  // Erreurs survenues dans le navigateur d'un visiteur : écrites dans le journal du serveur pour les corriger.
  app.post('/api/client-errors', limitPerVisitor(10, 30), express.json({ limit: '20kb' }), (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    const s = (v: unknown, n: number) => String(v ?? '').slice(0, n)
    console.error('[navigateur]', JSON.stringify({ message: s(b.message, 500), where: s(b.where, 60), url: s(b.url, 300), ua: s(req.headers['user-agent'], 300), stack: s(b.stack, 3000) }))
    res.status(204).end()
  })
  app.use('/api/auth', authRoutes)
  app.use('/api/geo', geoRoutes)
  app.use('/api', accountRoutes)
  app.use('/api', contactRequestRoutes)
  app.use('/api', visitRoutes)
  app.use('/api', agencyRoutes)
  app.use((_req, _res, next) => next(new HttpError(404, 'Page introuvable.')))
  app.use(errorHandler)
  return app
}
