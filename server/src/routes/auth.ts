import { Router } from 'express'
import { z } from 'zod'
import { Prisma, type User } from '@prisma/client'
import { prisma } from '../db.js'
import { env } from '../env.js'
import { HttpError } from '../lib/http.js'
import { hashToken, newToken } from '../lib/tokens.js'
import { layout, NO_MAIL_DOMAIN, sendEmail } from '../lib/email.js'
import { allowEmailTo, limitPerVisitor } from '../lib/rateLimit.js'
import { createSession, deleteSession, requireUser, sessionToken } from '../services/session.js'

/** Connexion sans mot de passe : un lien envoyé par email. L'espace s'ouvre aussi sans adresse (POST /agence/open). */
const router = Router()
const limiter = limitPerVisitor(15, 20)
const LINK_MINUTES = 30

const emailSchema = z.object({ email: z.email('Email invalide').max(200).transform((e) => e.trim().toLowerCase()) })

export const publicUser = (u: User) => ({ id: u.id, email: u.email.endsWith(`@${NO_MAIL_DOMAIN}`) ? '' : u.email, emailVerified: Boolean(u.emailVerifiedAt) })

async function sendMagicLink(email: string): Promise<void> {
  const token = newToken()
  await prisma.loginToken.create({ data: { tokenHash: hashToken(token), email, expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000) } })
  const mail = layout({
    title: 'Votre lien de connexion.',
    paragraphs: [`Cliquez sur le bouton pour ouvrir votre espace. Ce lien est valable ${LINK_MINUTES} minutes.`, "Si vous n'avez rien demandé, ignorez cet email."],
    cta: { label: 'Ouvrir mon espace', url: `${env.CLIENT_URL}/connexion/lien?jeton=${encodeURIComponent(token)}` },
  })
  allowEmailTo(email)
  await sendEmail({ to: email, subject: 'Connexion à Bailio', ...mail })
}

// Même réponse que l'adresse soit connue ou non : l'espace est créé au clic sur le lien.
router.post('/magic-link', limiter, async (req, res) => {
  const { email } = emailSchema.parse(req.body)
  void sendMagicLink(email).catch((e) => {
    if (!(e instanceof HttpError && e.status === 429)) console.error('[auth] lien de connexion non envoyé :', e)
  })
  res.json({ success: true, data: { sent: true } })
})

/**
 * Relie un espace ouvert sans adresse à l'adresse confirmée. Si cette adresse a déjà un compte, l'agence le rejoint.
 * Les anciennes sessions de l'espace provisoire sont fermées : seule la personne qui a reçu l'email garde l'accès.
 */
async function attachSpace(fromId: string, email: string): Promise<User> {
  return prisma.$transaction(async (tx) => {
    const from = await tx.user.findUnique({ where: { id: fromId } })
    const target = await tx.user.findUnique({ where: { email } })
    if (!from || !from.email.endsWith(`@${NO_MAIL_DOMAIN}`)) return target ? tx.user.update({ where: { id: target.id }, data: { emailVerifiedAt: new Date() } }) : tx.user.create({ data: { email, emailVerifiedAt: new Date() } })
    await tx.agencyMember.updateMany({ where: { userId: from.id }, data: { email, acceptedAt: new Date(), ...(target ? { userId: target.id } : {}) } })
    if (target) {
      await tx.user.delete({ where: { id: from.id } })
      return tx.user.update({ where: { id: target.id }, data: { emailVerifiedAt: new Date() } })
    }
    await tx.session.deleteMany({ where: { userId: from.id } })
    return tx.user.update({ where: { id: from.id }, data: { email, emailVerifiedAt: new Date() } })
  })
}

router.post('/magic-link/verify', limiter, async (req, res) => {
  // Un lien tronqué (copié à moitié depuis l'email) reçoit le même message qu'un lien expiré.
  const token = z.object({ token: z.string().min(10).max(200) }).safeParse(req.body).data?.token
  const row = token ? await prisma.loginToken.findUnique({ where: { tokenHash: hashToken(token) } }) : null
  // Le lien est consommé en une seule écriture conditionnelle : deux clics simultanés n'ouvrent pas deux sessions.
  const used = row ? await prisma.loginToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } }) : null
  if (!row || !used?.count) throw new HttpError(400, 'Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.')
  const attach = (row.signup as { attach?: unknown } | null)?.attach
  if (row.signup) await prisma.loginToken.update({ where: { id: row.id }, data: { signup: Prisma.DbNull } })
  const user = typeof attach === 'string' ? await attachSpace(attach, row.email) : await prisma.user.upsert({ where: { email: row.email }, update: { emailVerifiedAt: new Date() }, create: { email: row.email, emailVerifiedAt: new Date() } })
  res.json({ success: true, data: { sessionToken: await createSession(user.id, req), user: publicUser(user) } })
})

router.get('/me', requireUser, (req, res) => {
  res.json({ success: true, data: publicUser(req.user!) })
})

router.post('/logout', async (req, res) => {
  const token = sessionToken(req)
  if (token) await deleteSession(token)
  res.json({ success: true, data: { loggedOut: true } })
})

export default router
