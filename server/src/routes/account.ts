import { Router } from 'express'
import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { prisma } from '../db.js'
import { docsLocked, type CandidateFollow } from '../domain/candidates.js'
import { requireUser } from '../services/session.js'
import { publicUser } from './auth.js'
import { HttpError } from '../lib/http.js'
import { layout, NO_MAIL_DOMAIN, sendEmail } from '../lib/email.js'
import { allowPerKey, limitPerVisitor } from '../lib/rateLimit.js'
import { hashToken } from '../lib/tokens.js'
import { deleteAccount } from '../services/agency.js'
import { documentBytes } from '../services/documentBytes.js'
import { fileSlug, sendFile } from './helpers.js'
import { deviceLabel } from '../domain/device.js'

/** Compte : export et suppression des données (RGPD). */
const router = Router()
// Session exigée sur les adresses de ce routeur seulement : une adresse inconnue reçoit « Page introuvable ».
router.use(['/account'], requireUser)

// ── Actions sensibles : confirmées par un code envoyé par email ──────────────

const CODE_MINUTES = 10
const purposeSchema = z.enum(['EXPORT', 'DELETE'])
const PURPOSE_LABEL = { EXPORT: 'télécharger toutes vos données', DELETE: 'supprimer définitivement votre compte' } as const

router.post('/account/confirm-code', limitPerVisitor(10, 5), async (req, res) => {
  const user = req.user!
  const { purpose } = z.object({ purpose: purposeSchema }).parse(req.body)
  // Chaque code redonne 5 essais : au plus 5 codes par heure et par compte, quelle que soit l'adresse IP.
  allowPerKey('confirm-code', user.id, 5, 60, 'Plusieurs codes ont déjà été envoyés. Réessayez dans une heure.')
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  await prisma.actionCode.deleteMany({ where: { userId: user.id, purpose } })
  await prisma.actionCode.create({ data: { userId: user.id, purpose, codeHash: hashToken(`${user.id}:${purpose}:${code}`), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) } })
  const mail = layout({
    title: `Votre code de confirmation : ${code}`,
    paragraphs: [
      `Quelqu’un (sans doute vous) a demandé à ${PURPOSE_LABEL[purpose]} sur Bailio.`,
      `Saisissez ce code pour confirmer : ${code}. Il est valable ${CODE_MINUTES} minutes.`,
      'Si vous n’êtes pas à l’origine de cette demande, ne communiquez ce code à personne et déconnectez les autres appareils depuis « Mon compte ».',
    ],
  })
  await sendEmail({ to: user.email, subject: `Code de confirmation : ${code}`, ...mail })
  res.json({ success: true, data: { sentTo: user.email, minutes: CODE_MINUTES } })
})

/** Vérifie le code (5 essais), puis le consomme : il ne sert qu'une fois. */
async function useCode({ id: userId, email }: { id: string; email: string }, purpose: z.infer<typeof purposeSchema>, code: unknown) {
  // Espace sans adresse : aucun code ne peut partir. Ce navigateur est déjà la seule clé de l'espace.
  if (email.endsWith(`@${NO_MAIL_DOMAIN}`)) return
  const parsed = z.string().trim().regex(/^\d{6}$/, 'Le code compte 6 chiffres.').safeParse(code)
  if (!parsed.success) throw new HttpError(400, 'Saisissez le code à 6 chiffres reçu par email.')
  const row = await prisma.actionCode.findFirst({ where: { userId, purpose }, orderBy: { createdAt: 'desc' } })
  if (!row || row.expiresAt < new Date()) throw new HttpError(400, 'Ce code a expiré. Demandez-en un nouveau.')
  // Un essai est réservé avant la comparaison, en une écriture conditionnelle : des requêtes envoyées en même temps
  // ne peuvent pas dépasser les 5 essais.
  const reserved = await prisma.actionCode.updateMany({ where: { id: row.id, attempts: { lt: 5 } }, data: { attempts: { increment: 1 } } })
  if (!reserved.count) throw new HttpError(429, 'Trop d’essais. Demandez un nouveau code.')
  if (row.codeHash !== hashToken(`${userId}:${purpose}:${parsed.data}`)) throw new HttpError(400, 'Code incorrect.')
  const consumed = await prisma.actionCode.deleteMany({ where: { id: row.id } })
  if (!consumed.count) throw new HttpError(400, 'Ce code a déjà servi. Demandez-en un nouveau.')
}

// Export de toutes les données du compte (RGPD, art. 20). Les fichiers sont listés, pas inclus.
router.post('/account/export', async (req, res) => {
  const userId = req.user!.id
  await useCode(req.user!, 'EXPORT', (req.body as { code?: unknown } | undefined)?.code)
  const [user, properties, tenants, leases, payments, expenses, inventories, reminders, documents, files, candidates, contacts, interventions, structures] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.property.findMany({ where: { userId } }),
    prisma.tenant.findMany({ where: { userId } }),
    prisma.lease.findMany({ where: { userId } }),
    prisma.payment.findMany({ where: { userId } }),
    prisma.expense.findMany({ where: { userId } }),
    prisma.inventory.findMany({ where: { userId } }),
    prisma.reminder.findMany({ where: { userId } }),
    prisma.document.findMany({ where: { userId }, select: { id: true, kind: true, title: true, version: true, period: true, sha256: true, createdAt: true } }),
    prisma.fileBlob.findMany({ where: { userId }, select: { id: true, name: true, mimeType: true, sizeBytes: true, createdAt: true } }),
    prisma.candidate.findMany({ where: { userId } }),
    prisma.contact.findMany({ where: { userId } }),
    prisma.intervention.findMany({ where: { userId } }),
    prisma.structure.findMany({ where: { userId } }),
  ])
  // Agences dont la personne est membre : leurs fiches (les fichiers sont listés, pas inclus).
  const agencyIds = (await prisma.agencyMember.findMany({ where: { userId, acceptedAt: { not: null }, revokedAt: null } })).map((m) => m.agencyId)
  const agencies = await prisma.agency.findMany({ where: { id: { in: agencyIds } }, include: { members: true, clients: true, deals: true, prospects: true, appointments: true, offers: true, events: true, messages: true, files: { select: { id: true, name: true, category: true, mimeType: true, sizeBytes: true, createdAt: true } } } })
  res.setHeader('Content-Disposition', 'attachment; filename="bailio-export.json"')
  // Candidatures : sans les jetons du candidat (dépôt, suivi), et sans les fichiers encore cachés (visite non confirmée).
  const safeCandidates = candidates.map((c) => {
    const { uploadToken: _u, followHashes: _f, ...d } = (c.data ?? {}) as Record<string, unknown> & { documents?: { fileId?: string | null }[] }
    const locked = docsLocked(c.data as unknown as CandidateFollow)
    return { ...c, data: { ...d, documents: (d.documents ?? []).map((doc) => (locked ? { ...doc, fileId: null } : doc)) } }
  })
  res.json({ exportedAt: new Date().toISOString(), user: { ...publicUser(user), profile: user.profile }, properties, tenants, leases, payments, expenses, inventories, reminders, documents, files, candidates: safeCandidates, contacts, interventions, structures, agencies })
})

// Suppression définitive du compte et de toutes ses données (RGPD, art. 17).
router.delete('/account', async (req, res) => {
  const user = req.user!
  await useCode(user, 'DELETE', (req.body as { code?: unknown } | undefined)?.code)
  await deleteAccount(user.id)
  const mail = layout({ title: 'Votre compte Bailio est supprimé.', paragraphs: ['Votre compte et toutes ses données ont été supprimés définitivement.', 'Merci d’avoir utilisé Bailio.'] })
  sendEmail({ to: user.email, subject: 'Compte Bailio supprimé', ...mail }).catch(() => undefined)
  res.json({ success: true, data: { deleted: true } })
})

// ── Documents de l'ancien Bailio (location) ──────────────────────────────────

router.get('/account/documents', async (req, res) => {
  res.json({ success: true, data: await prisma.document.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, kind: true, createdAt: true } }) })
})
router.get('/account/documents/:id', async (req, res) => {
  const doc = await prisma.document.findFirst({ where: { id: String(req.params.id), userId: req.user!.id } })
  if (!doc) throw new HttpError(404, 'Document introuvable.')
  const { bytes, mime } = await documentBytes(req.user!, doc)
  sendFile(res, bytes, mime, `${fileSlug(doc.title)}.${mime === 'application/pdf' ? 'pdf' : (mime.split('/')[1] ?? 'bin')}`, false)
})

// ── Appareils connectés ──────────────────────────────────────────────────────

router.get('/account/sessions', async (req, res) => {
  const rows = await prisma.session.findMany({ where: { userId: req.user!.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' } })
  res.json({
    success: true,
    data: rows.map((s) => ({ id: s.id, device: deviceLabel(s.userAgent), ip: s.ip, createdAt: s.createdAt.toISOString(), lastSeenAt: (s.lastSeenAt ?? s.createdAt).toISOString(), current: s.id === req.sessionId })),
  })
})

router.delete('/account/sessions/:id', async (req, res) => {
  await prisma.session.deleteMany({ where: { id: String(req.params.id), userId: req.user!.id } })
  res.json({ success: true, data: { revoked: true } })
})

// « Déconnecter tous les autres appareils »
router.post('/account/sessions/revoke-others', async (req, res) => {
  const r = await prisma.session.deleteMany({ where: { userId: req.user!.id, NOT: { id: req.sessionId ?? '' } } })
  // Les liens de connexion encore valables (emails, QR code de l'état des lieux) ouvriraient de nouvelles sessions.
  await prisma.loginToken.updateMany({ where: { email: req.user!.email, usedAt: null }, data: { usedAt: new Date() } })
  res.json({ success: true, data: { revoked: r.count } })
})

export default router
