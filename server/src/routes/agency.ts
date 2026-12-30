import { randomUUID } from 'node:crypto'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import type { AgencyDeal, Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { env } from '../env.js'
import * as A from '../domain/agency.js'
import type { DealData, Json } from '../domain/agency.js'
import { layout, NO_MAIL_DOMAIN, sendEmail } from '../lib/email.js'
import { HttpError } from '../lib/http.js'
import { hashToken, newToken } from '../lib/tokens.js'
import { allowEmailTo, allowPerKey, limitPerVisitor } from '../lib/rateLimit.js'
import { createSession, optionalUser, requireUser } from '../services/session.js'
import { salesOf } from '../services/dvf.js'
import { seedExample } from '../services/agencyExample.js'
import * as S from '../services/agency.js'
import * as D from '../services/agencyDocs.js'
import { publicUser } from './auth.js'
import { fileSlug, sendPdf, upload } from './helpers.js'

/** Bailio Agence (/agence) et l'annonce publique (/annonce/:code). Toute requête est limitée à l'agence de la personne. */
const router = Router()
const ok = (res: Response, data: unknown = {}) => void res.json({ success: true, data })
const id = (req: Request, k = 'id') => String(req.params[k])

// ── Saisie libre des fiches : bornée en taille et en profondeur ──────────────

function clean(v: unknown, depth = 0): any {
  if (v === null || typeof v === 'boolean') return v
  if (typeof v === 'number') return Number.isFinite(v) && Math.abs(v) < 1e12 ? v : null
  if (typeof v === 'string') return v.slice(0, 6000)
  if (depth > 5) return null
  if (Array.isArray(v)) return v.slice(0, 120).map((x) => clean(x, depth + 1))
  if (typeof v === 'object') {
    const o: Json = {}
    for (const [k, x] of Object.entries(v as Json).slice(0, 120)) if (/^[A-Za-z][\w-]{0,40}$/.test(k) && k !== 'constructor' && x !== undefined) o[k] = clean(x, depth + 1)
    return o
  }
  return null
}
const body = (req: Request): Json => {
  const v = clean(req.body ?? {})
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
}
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Indiquez une date.').refine((d) => !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'Cette date n’existe pas.')
const pastDate = isoDate.refine((d) => d <= S.today(), 'Cette date est dans le futur.')
const cents = z.number().int().min(0).max(100_000_000_00)
const png = z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Signature illisible. Recommencez.').max(600_000)
const email = z.email('Vérifiez l’adresse email.').max(200).transform((e) => e.trim().toLowerCase())
const optEmail = z.union([z.literal('').transform(() => null), z.null(), email]).optional()

// ── Annonce publique ─────────────────────────────────────────────────────────

async function published(code: string) {
  const d = await prisma.agencyDeal.findUnique({ where: { adCode: code }, include: { agency: true } })
  if (!d || d.status !== 'AVAILABLE') throw new HttpError(404, 'Cette annonce n’est plus en ligne.')
  return d
}
router.get('/annonce/:code', limitPerVisitor(10, 120), async (req, res) => {
  const d = await published(id(req, 'code'))
  const x = S.dealData(d)
  const f = A.propertyFacts(x)
  const m = await prisma.agencyMember.findUnique({ where: { id: d.memberId } })
  const l = A.mainLot(x)
  const feat = l.features ?? {}
  // L'adresse exacte n'est jamais donnée : la ville suffit avant une visite.
  ok(res, {
    ref: d.ref, hook: x.ad?.hook ?? '', description: x.ad?.description ?? '', photos: x.ad?.photos ?? [], priceCents: A.dealPrice(x), kindLabel: f.kindLabel, city: f.city, postalCode: f.postalCode, surface: f.surface, rooms: f.rooms, bedrooms: f.bedrooms, floor: feat.floor ?? null, year: feat.year ?? null, heating: feat.heating ?? null, outdoors: f.outdoors, dpe: f.dpe, ges: f.ges,
    legal: A.adLegal(x, S.asData(d.agency.data)).lines,
    agency: { name: d.agency.name, phone: m?.phone ?? S.asData(d.agency.data).phone ?? null, contact: m?.name ?? null, card: S.asData(d.agency.data).cardNumber ?? null },
  })
})
router.get('/annonce/:code/photo/:file', limitPerVisitor(10, 400), async (req, res) => {
  const d = await published(id(req, 'code'))
  if (!((S.dealData(d).ad?.photos ?? []) as string[]).includes(id(req, 'file'))) throw new HttpError(404, 'Photo introuvable.')
  const f = await prisma.agencyFile.findFirst({ where: { id: id(req, 'file'), agencyId: d.agencyId, category: 'PHOTO' } })
  if (!f) throw new HttpError(404, 'Photo introuvable.')
  res.setHeader('Content-Type', f.mimeType)
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.send(Buffer.from(f.data))
})
router.post('/annonce/:code/contact', limitPerVisitor(60, 8), async (req, res) => {
  const d = await published(id(req, 'code'))
  const b = z.object({ name: z.string().trim().min(2, 'Indiquez votre nom.').max(120), email, phone: z.string().trim().max(30).optional(), message: z.string().trim().max(2000).optional() }).parse(req.body)
  const p = await prisma.agencyProspect.create({ data: { agencyId: d.agencyId, memberId: d.memberId, kind: 'BUYER', name: b.name, email: b.email, phone: b.phone || null, source: 'Annonce en ligne', dealId: d.id, data: { message: b.message ?? '' } } })
  await S.log(null, d.agencyId, 'Demande reçue depuis l’annonce en ligne', { dealId: d.id, prospectId: p.id })
  const m = await prisma.agencyMember.findUnique({ where: { id: d.memberId } })
  if (m) {
    const mail = layout({ title: 'Un acquéreur vous écrit.', paragraphs: [`${b.name} est intéressé par votre bien réf. ${d.ref}.`, b.message || 'Sans message.', `Email : ${b.email}${b.phone ? `, téléphone : ${b.phone}` : ''}`], cta: { label: 'Ouvrir la demande', url: `${env.CLIENT_URL}/agence/prospects/${p.id}` } })
    sendEmail({ to: m.email, subject: `Nouvelle demande, réf. ${d.ref}`, ...mail, replyTo: b.email }).catch((e) => console.error('[annonce]', (e as Error).message))
  }
  ok(res, { sent: true })
})

// ── Entrer sans mot de passe ni compte ───────────────────────────────────────

/** Un espace neuf, propre à ce navigateur : personne d'autre ne le voit. L'adresse email s'ajoute plus tard. */
router.post('/agence/open', limitPerVisitor(60, 12), optionalUser, async (req, res) => {
  const b = z.object({ name: z.string().trim().max(120).optional(), example: z.boolean().optional() }).parse(req.body ?? {})
  let user = req.user ?? null
  if (user && (await S.memberOf(user.id))) return ok(res, { sessionToken: null, user: publicUser(user) })
  const fresh = !user
  user ??= await prisma.user.create({ data: { email: `espace-${randomUUID()}@${NO_MAIL_DOMAIN}` } })
  const agency = await prisma.agency.create({ data: { name: b.name || (b.example ? 'Agence d’exemple' : 'Mon agence') } })
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Vous'
  const m = await prisma.agencyMember.create({ data: { agencyId: agency.id, userId: user.id, email: user.email, name, role: 'DIRECTOR', acceptedAt: new Date() } })
  if (b.example) await seedExample(agency.id, m.id, name)
  ok(res, { sessionToken: fresh ? await createSession(user.id, req) : null, user: publicUser(user) })
})

router.use('/agence', requireUser)

router.get('/agence/me', async (req, res) => {
  const u = req.user!
  const m = await S.memberOf(u.id)
  const invitations = u.emailVerifiedAt ? await prisma.agencyMember.findMany({ where: { email: u.email, acceptedAt: null, revokedAt: null }, include: { agency: { select: { name: true } } } }) : []
  const members = m ? await prisma.agencyMember.findMany({ where: { agencyId: m.agencyId }, orderBy: { createdAt: 'asc' } }) : []
  ok(res, {
    user: publicUser(u),
    // Adresse provisoire : l'espace n'est ouvert que dans ce navigateur.
    hasEmail: !u.email.endsWith(`@${NO_MAIL_DOMAIN}`),
    agency: m ? { id: m.agency.id, name: m.agency.name, data: m.agency.data } : null,
    member: m ? { id: m.id, name: m.name, phone: m.phone, role: m.role, rate: m.rate } : null,
    members: members.map((x) => ({ id: x.id, name: x.name, email: x.email.endsWith(`@${NO_MAIL_DOMAIN}`) ? '' : x.email, phone: x.phone, role: x.role, rate: m?.role === 'DIRECTOR' || x.id === m?.id ? x.rate : null, accepted: Boolean(x.acceptedAt), revoked: Boolean(x.revokedAt) })),
    templates: m ? (S.asData(m.agency.data).templates ?? A.DEFAULT_TEMPLATES) : [],
    invitations: invitations.map((x) => ({ id: x.id, agency: x.agency.name })),
    prospects: m ? await prisma.agencyProspect.count({ where: { agencyId: m.agencyId, status: 'TODO' } }) : 0,
  })
})

router.post('/agence/invitations/:id/accept', async (req, res) => {
  const u = req.user!
  const r = u.emailVerifiedAt ? await prisma.agencyMember.updateMany({ where: { id: id(req), email: u.email, acceptedAt: null, revokedAt: null }, data: { userId: u.id, acceptedAt: new Date() } }) : { count: 0 }
  if (!r.count) throw new HttpError(404, 'Cette invitation n’existe plus.')
  ok(res)
})

/** Relier l'espace à une adresse : un lien part par email, l'espace s'ouvre ensuite depuis n'importe quel appareil. */
router.post('/agence/email', limitPerVisitor(15, 6), async (req, res) => {
  const { email: to } = z.object({ email }).parse(req.body)
  if (!req.user!.email.endsWith(`@${NO_MAIL_DOMAIN}`)) throw new HttpError(400, 'Votre espace est déjà relié à une adresse.')
  const token = newToken()
  allowEmailTo(to)
  await prisma.loginToken.create({ data: { tokenHash: hashToken(token), email: to, expiresAt: new Date(Date.now() + 30 * 60_000), signup: { attach: req.user!.id } } })
  const mail = layout({ title: 'Reliez votre espace à cette adresse.', paragraphs: ['Cliquez sur le bouton : votre espace d’agence s’ouvrira ensuite depuis n’importe quel appareil, sans mot de passe.', 'Ce lien est valable 30 minutes. Si vous n’avez rien demandé, ignorez cet email.'], cta: { label: 'Confirmer mon adresse', url: `${env.CLIENT_URL}/connexion/lien?jeton=${encodeURIComponent(token)}` } })
  await sendEmail({ to, subject: 'Confirmez votre adresse', ...mail })
  ok(res, { sent: true })
})

router.use('/agence', S.requireMember)
const director = (req: Request) => {
  if (req.member!.role !== 'DIRECTOR') throw new HttpError(403, 'Seul le responsable de l’agence peut faire cela.')
}

// ── Réglages et équipe ───────────────────────────────────────────────────────

router.put('/agence/settings', async (req, res) => {
  director(req)
  const b = body(req)
  const name = String(b.name ?? req.agency!.name).trim().slice(0, 120)
  if (!name) throw new HttpError(400, 'Indiquez le nom de l’agence.')
  delete b.name
  ok(res, await prisma.agency.update({ where: { id: req.agency!.id }, data: { name, data: { ...S.asData(req.agency!.data), ...b } as Prisma.InputJsonObject }, select: { name: true, data: true } }))
})
router.put('/agence/profile', async (req, res) => {
  const b = z.object({ name: z.string().trim().min(1, 'Indiquez votre nom.').max(120), phone: z.string().trim().max(30).nullish() }).parse(req.body)
  await prisma.agencyMember.update({ where: { id: req.member!.id }, data: { name: b.name, phone: b.phone || null } })
  ok(res)
})
router.post('/agence/members', async (req, res) => {
  director(req)
  S.requireEmail(req)
  const b = z.object({ name: z.string().trim().min(1, 'Indiquez son nom.').max(120), email, rate: z.number().int().min(0).max(10_000).default(0) }).parse(req.body)
  allowPerKey('agency-invite', req.agency!.id, 20, 24 * 60, 'Trop d’invitations aujourd’hui. Réessayez demain.')
  const old = await prisma.agencyMember.findUnique({ where: { agencyId_email: { agencyId: req.agency!.id, email: b.email } } })
  if (old && !old.revokedAt) throw new HttpError(409, 'Cette personne fait déjà partie de l’équipe.')
  // Une personne retirée puis réinvitée doit accepter de nouveau.
  const m = old ? await prisma.agencyMember.update({ where: { id: old.id }, data: { name: b.name, rate: b.rate, revokedAt: null, acceptedAt: null, userId: null } }) : await prisma.agencyMember.create({ data: { agencyId: req.agency!.id, email: b.email, name: b.name, rate: b.rate } })
  const mail = layout({ title: `${req.agency!.name} vous invite.`, paragraphs: [`${S.signer(req.member!, req.agency!).name} vous invite à rejoindre son agence sur Bailio.`, 'Connectez-vous avec cette adresse, puis acceptez l’invitation. Pas de mot de passe.'], cta: { label: 'Rejoindre l’agence', url: `${env.CLIENT_URL}/connexion` } })
  allowEmailTo(b.email)
  await sendEmail({ to: b.email, subject: `Rejoindre ${req.agency!.name}`, ...mail })
  ok(res, { id: m.id })
})
router.put('/agence/members/:id', async (req, res) => {
  director(req)
  const b = z.object({ rate: z.number().int().min(0).max(10_000), role: z.enum(['DIRECTOR', 'AGENT']).optional() }).parse(req.body)
  const role = id(req) === req.member!.id ? 'DIRECTOR' : b.role
  const r = await prisma.agencyMember.updateMany({ where: { id: id(req), agencyId: req.agency!.id }, data: { rate: b.rate, ...(role ? { role } : {}) } })
  if (!r.count) throw new HttpError(404, 'Conseiller introuvable.')
  ok(res)
})
router.delete('/agence/members/:id', async (req, res) => {
  director(req)
  if (id(req) === req.member!.id) throw new HttpError(400, 'Vous ne pouvez pas vous retirer vous-même.')
  const r = await prisma.agencyMember.updateMany({ where: { id: id(req), agencyId: req.agency!.id }, data: { revokedAt: new Date() } })
  if (!r.count) throw new HttpError(404, 'Conseiller introuvable.')
  // Ses dossiers et ses clients reviennent au responsable : aucun ne reste sans suivi.
  const move = { where: { agencyId: req.agency!.id, memberId: id(req) }, data: { memberId: req.member!.id } }
  await prisma.$transaction([prisma.agencyDeal.updateMany({ ...move, where: { ...move.where, status: { notIn: ['SOLD', 'CLOSED'] } } }), prisma.agencyClient.updateMany(move), prisma.agencyProspect.updateMany(move), prisma.agencyAppointment.updateMany({ ...move, where: { ...move.where, doneAt: null } })])
  ok(res)
})

// ── Accueil ──────────────────────────────────────────────────────────────────

const apptView = (a: { id: string; kind: string; title: string; startsAt: Date; doneAt: Date | null; dealId: string | null; clientId: string | null; memberId: string; data: unknown }, names: Map<string, string>, deals: Map<string, AgencyDeal>) => {
  const d = a.dealId ? deals.get(a.dealId) : undefined
  const { signature, ...data } = S.asData(a.data)
  return { id: a.id, kind: a.kind, title: a.title, startsAt: a.startsAt, doneAt: a.doneAt, memberId: a.memberId, client: a.clientId ? { id: a.clientId, name: names.get(a.clientId) ?? '' } : null, deal: d ? { id: d.id, ref: d.ref, address: A.propertyFacts(S.dealData(d)).address } : null, data: { ...data, signed: Boolean(signature) } }
}
const allDeals = (agencyId: string) => prisma.agencyDeal.findMany({ where: { agencyId }, orderBy: { updatedAt: 'desc' } })

router.get('/agence/home', async (req, res) => {
  const agencyId = req.agency!.id
  const t = S.today()
  const start = new Date(Date.parse(`${t}T00:00:00Z`) - 3 * 3_600_000)
  const [deals, names, appts, offers, prospects] = await Promise.all([
    allDeals(agencyId),
    S.namesOf(agencyId),
    prisma.agencyAppointment.findMany({ where: { agencyId, doneAt: null, startsAt: { gte: new Date(start.getTime() - 30 * 86_400_000) } }, orderBy: { startsAt: 'asc' }, take: 60 }),
    prisma.agencyOffer.findMany({ where: { agencyId, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.agencyProspect.findMany({ where: { agencyId, status: 'TODO' }, orderBy: { createdAt: 'desc' }, take: 6 }),
  ])
  const by = new Map(deals.map((d) => [d.id, d]))
  const month = `${t.slice(0, 7)}-01`
  const s = A.computeStats(deals.map((d) => ({ memberId: d.memberId, status: d.status as A.DealStatus, createdAt: d.createdAt.toISOString(), data: S.dealData(d) })), month, `${t.slice(0, 7)}-31`)
  const priorities: Array<{ label: string; detail: string; to: string; urgent: boolean }> = []
  for (const a of appts.filter((x) => x.startsAt < new Date() && x.kind !== 'REMINDER')) priorities.push({ label: a.kind === 'VISIT' ? 'Noter le retour de la visite' : 'Rendez-vous passé : le clore', detail: [a.clientId && names.get(a.clientId), a.dealId && by.get(a.dealId)?.ref].filter(Boolean).join(' · '), to: '/agence/agenda', urgent: false })
  for (const a of appts.filter((x) => x.kind === 'REMINDER' && x.startsAt.getTime() < start.getTime() + 27 * 3_600_000)) priorities.push({ label: a.title, detail: `Rappel${a.clientId ? ` · ${names.get(a.clientId) ?? ''}` : ''}`, to: a.clientId ? `/agence/clients/${a.clientId}` : '/agence/agenda', urgent: a.startsAt < start })
  for (const o of offers) priorities.push({ label: `Offre de ${D.eur(o.amountCents)} à présenter`, detail: `Réf. ${by.get(o.dealId)?.ref ?? ''} · ${names.get(o.clientId) ?? ''}`, to: `/agence/ventes/${o.dealId}/offres`, urgent: true })
  for (const d of deals) {
    const x = S.dealData(d)
    const end = A.mandateDates(x.mandate).end
    if (end && ['AVAILABLE', 'OFFER'].includes(d.status) && end <= A.addDays(t, 30)) priorities.push({ label: end < t ? 'Mandat échu' : 'Mandat bientôt échu', detail: `Réf. ${d.ref} · ${D.day(end)}`, to: `/agence/ventes/${d.id}/mandat`, urgent: end < t })
    if (d.status === 'SIGNED') for (const c of (x.compromise?.conditions ?? []) as Json[]) if (!c.liftedAt && c.dueAt && c.dueAt <= A.addDays(t, 10)) priorities.push({ label: `Condition à lever : ${c.label}`, detail: `Réf. ${d.ref} · ${D.day(c.dueAt)}`, to: `/agence/ventes/${d.id}/conditions`, urgent: c.dueAt < t })
    if (d.status === 'SIGNED' && x.deed?.expectedAt && x.deed.expectedAt <= A.addDays(t, 14)) priorities.push({ label: 'Acte authentique proche', detail: `Réf. ${d.ref} · ${D.day(x.deed.expectedAt)}`, to: `/agence/ventes/${d.id}/acte`, urgent: false })
  }
  if (prospects.length) priorities.push({ label: `${prospects.length} prospect${prospects.length > 1 ? 's' : ''} à rappeler`, detail: prospects.slice(0, 2).map((p) => p.name).join(', '), to: '/agence/prospects', urgent: false })
  ok(res, {
    today: t,
    counts: { estimates: s.estimates, mandates: s.mandates, offers: await prisma.agencyOffer.count({ where: { agencyId, createdAt: { gte: new Date(`${month}T00:00:00Z`) } } }), compromises: s.compromises },
    priorities: priorities.sort((a, b) => Number(b.urgent) - Number(a.urgent)),
    deals: deals.slice(0, 40).map((d) => S.dealSummary(d, names, req.member!.id)),
    appointments: appts.filter((a) => a.startsAt >= start).slice(0, 12).map((a) => apptView(a, names, by)),
    offers: offers.map((o) => ({ id: o.id, amountCents: o.amountCents, createdAt: o.createdAt, client: names.get(o.clientId) ?? '', deal: { id: o.dealId, ref: by.get(o.dealId)?.ref ?? '', address: by.get(o.dealId) ? A.propertyFacts(S.dealData(by.get(o.dealId)!)).address : '', photo: by.get(o.dealId) ? S.dealData(by.get(o.dealId)!).photos?.[0] ?? null : null } })),
    prospects: prospects.map((p) => ({ id: p.id, name: p.name, kind: p.kind, source: p.source, createdAt: p.createdAt })),
  })
})

// ── Dossiers de vente ────────────────────────────────────────────────────────

router.get('/agence/deals', async (req, res) => {
  const names = await S.namesOf(req.agency!.id)
  ok(res, (await allDeals(req.agency!.id)).map((d) => S.dealSummary(d, names, req.member!.id)))
})
router.post('/agence/deals', async (req, res) => {
  const b = z.object({ kind: z.enum(['APARTMENT', 'HOUSE', 'PARKING', 'LAND', 'BUILDING', 'COMMERCIAL']), address: z.record(z.string(), z.unknown()).optional(), sellerId: z.string().nullish() }).parse(req.body)
  if (b.sellerId) await S.ownClient(req.agency!.id, b.sellerId)
  const data = S.newDealData(req.member!.id, b.kind)
  data.lots![0].address = clean(b.address ?? {})
  const n = await S.nextNumber(req.agency!.id, 'dealSeq')
  const d = await prisma.agencyDeal.create({ data: { agencyId: req.agency!.id, memberId: req.member!.id, ref: String(n).padStart(5, '0'), sellerIds: b.sellerId ? [b.sellerId] : [], data: data as Prisma.InputJsonObject } })
  await S.log(req.member!, req.agency!.id, 'Dossier créé', { dealId: d.id, clientId: b.sellerId })
  ok(res, { id: d.id })
})

const publicClient = (c: { id: string; name: string; email: string | null; phone: string | null; memberId: string; data: unknown; createdAt: Date; updatedAt: Date }) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, memberId: c.memberId, data: S.asData(c.data), createdAt: c.createdAt, updatedAt: c.updatedAt })

router.get('/agence/deals/:id', async (req, res) => {
  const agencyId = req.agency!.id
  const d = await S.ownDeal(agencyId, id(req))
  const x = S.dealData(d)
  const [names, people, visits, offers, files, events, messages] = await Promise.all([
    S.namesOf(agencyId),
    prisma.agencyClient.findMany({ where: { agencyId, id: { in: [...d.sellerIds, ...d.buyerIds] } } }),
    prisma.agencyAppointment.findMany({ where: { agencyId, dealId: d.id }, orderBy: { startsAt: 'desc' } }),
    prisma.agencyOffer.findMany({ where: { agencyId, dealId: d.id }, orderBy: { createdAt: 'desc' } }),
    prisma.agencyFile.findMany({ where: { agencyId, dealId: d.id }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, category: true, mimeType: true, sizeBytes: true, createdAt: true } }),
    prisma.agencyEvent.findMany({ where: { agencyId, dealId: d.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.agencyMessage.findMany({ where: { agencyId, dealId: d.id }, orderBy: { sentAt: 'desc' }, take: 200 }),
  ])
  const by = new Map([[d.id, d]])
  const accepted = offers.some((o) => o.status === 'ACCEPTED')
  const price = A.dealPrice(x)
  const kyc = Object.fromEntries(Object.entries(x.kyc ?? {}).map(([k, v]) => [k, { ...v, missing: A.KYC_REQUIRED.filter(([f]) => !v[f]).map(([, l]) => l), vigilance: v.validatedAt ? A.vigilance(v) : null }]))
  ok(res, {
    ...S.dealSummary(d, names, req.member!.id),
    data: { ...x, kyc, diagnostics: (x.diagnostics ?? []).map((g) => ({ ...g, until: g.doneAt ? A.diagnosticUntil(g.type, g.doneAt) : null })) },
    diagnosticTypes: A.DIAGNOSTICS.map((g) => ({ type: g.type, label: g.label })),
    adCode: d.adCode,
    people: people.map(publicClient),
    visits: visits.map((v) => apptView(v, names, by)),
    offers: offers.map((o) => ({ id: o.id, amountCents: o.amountCents, status: o.status, createdAt: o.createdAt, decidedAt: o.decidedAt, client: { id: o.clientId, name: names.get(o.clientId) ?? '' }, data: o.data })),
    files, events, messages,
    next: A.nextStep(x, { sellers: d.sellerIds.length, visits: visits.filter((v) => v.kind === 'VISIT').length, pendingOffers: offers.filter((o) => o.status === 'PENDING').length, accepted, status: d.status as A.DealStatus }),
    dates: A.mandateDates(x.mandate),
    fees: price && x.mandate ? { ...A.mandateFees(price, x.mandate.feesCents ?? 0, x.mandate.feesPayer), scaleCents: A.scaleFees(S.asData(req.agency!.data).scale, price) } : null,
    legal: A.adLegal(x, S.asData(req.agency!.data)),
    checks: A.adChecks(x, S.asData(req.agency!.data)),
    neededDiagnostics: A.neededDiagnostics(x),
    adUrl: d.adCode ? S.adUrl(d.adCode) : null,
  })
})

/** Champs que seules les actions dédiées écrivent (numéro du registre, signatures, envois). */
const LOCKED: Record<string, string[]> = {
  mandate: ['number', 'signedAt', 'amendments', 'fileId'],
  compromise: ['createdAt', 'signedAt', 'notifiedAt', 'coolingOffEnd', 'fileId'],
  deed: ['signedAt'],
  report: ['firstSentAt', 'sent'],
  ad: [],
  estimate: [],
  poster: [],
  sellerProfile: [],
}

router.put('/agence/deals/:id/section/:section', async (req, res) => {
  const section = id(req, 'section')
  const d = await S.ownDeal(req.agency!.id, id(req))
  const b = body(req)
  const v = b.value
  const lists = ['lots', 'photos', 'diagnostics', 'services', 'split']
  if (!(section in LOCKED) && !lists.includes(section)) throw new HttpError(404, 'Rubrique inconnue.')
  if (section === 'mandate' && S.dealData(d).mandate?.signedAt) throw new HttpError(409, 'Le mandat est signé. Un nouveau prix passe par un avenant.')
  if (section === 'compromise' && S.dealData(d).compromise?.signedAt) {
    const allowed = new Set(['conditions', 'escrow', 'sellerNotary', 'buyerNotary'])
    if (Object.keys(v ?? {}).some((k) => !allowed.has(k) && !LOCKED.compromise.includes(k) && JSON.stringify(v[k]) !== JSON.stringify(S.dealData(d).compromise![k]))) throw new HttpError(409, 'Le compromis est signé : son contenu ne change plus.')
  }
  if (section === 'diagnostics' && !A.mandateSigned(S.dealData(d))) throw new HttpError(409, 'Faites d’abord signer le mandat.')
  if (lists.includes(section) ? !Array.isArray(v) : !v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'Saisie illisible. Rechargez la page.')
  if (section === 'lots' && (!v.length || !v.some((l: Json) => l?.main))) throw new HttpError(400, 'Gardez au moins le lot principal.')
  if (section === 'split') {
    const e = A.splitError(v)
    if (e) throw new HttpError(400, e)
    const ids = new Set((await prisma.agencyMember.findMany({ where: { agencyId: req.agency!.id }, select: { id: true } })).map((m) => m.id))
    if (v.some((l: Json) => !ids.has(l.memberId))) throw new HttpError(400, 'Choisissez un conseiller de l’agence.')
  }
  // Photos et fichiers : seulement ceux de ce dossier.
  const photoList: string[] | null = section === 'photos' ? v : section === 'ad' ? v.photos ?? [] : null
  if (photoList) {
    const n = await prisma.agencyFile.count({ where: { agencyId: req.agency!.id, dealId: d.id, category: 'PHOTO', id: { in: photoList.map(String) } } })
    if (n !== new Set(photoList).size || photoList.length !== n) throw new HttpError(400, 'Une photo n’existe plus. Rechargez la page.')
  }
  await S.patchDeal(d.id, (x) => {
    if (lists.includes(section)) (x as Json)[section] = v
    else {
      const old = ((x as Json)[section] ?? {}) as Json
      const next = { ...old, ...v }
      for (const k of LOCKED[section]) if (k in old) next[k] = old[k]; else delete next[k]
      ;(x as Json)[section] = next
    }
    if (section === 'photos' && x.ad?.photos) x.ad.photos = x.ad.photos.filter((p: string) => v.includes(p))
  })
  const label: Record<string, string> = { lots: 'Bien modifié', photos: 'Photos modifiées', diagnostics: 'Diagnostics modifiés', services: 'Prestations modifiées', split: 'Clés de répartition modifiées', mandate: 'Mandat modifié', compromise: 'Compromis modifié', deed: 'Acte modifié', ad: 'Annonce modifiée', estimate: 'Estimation modifiée', poster: 'Affiche modifiée', report: 'Compte rendu modifié', sellerProfile: 'Profil vendeur modifié' }
  // Plusieurs enregistrements de suite d'une même rubrique : une seule ligne d'historique.
  const last = await prisma.agencyEvent.findFirst({ where: { dealId: d.id }, orderBy: { createdAt: 'desc' } })
  if (!(last?.action === label[section] && last.actor === req.member!.name && Date.now() - last.createdAt.getTime() < 10 * 60_000)) await S.log(req.member!, req.agency!.id, label[section], { dealId: d.id })
  ok(res)
})

router.post('/agence/deals/:id/favorite', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  await S.patchDeal(d.id, (x) => {
    const f = new Set(x.favorites ?? [])
    if (!f.delete(req.member!.id)) f.add(req.member!.id)
    x.favorites = [...f]
  })
  ok(res)
})
router.post('/agence/deals/:id/off-market', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  const on = !S.dealData(d).offMarket
  await S.patchDeal(d.id, (x) => void (x.offMarket = on), on ? { adCode: null } : {})
  await S.log(req.member!, req.agency!.id, on ? 'Passé en vente discrète (annonce retirée)' : 'Fin de la vente discrète', { dealId: d.id })
  ok(res)
})
router.post('/agence/deals/:id/close', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(2, 'Indiquez la raison.').max(500) }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  if (d.status === 'SOLD') throw new HttpError(409, 'Ce bien est vendu.')
  await S.patchDeal(d.id, (x) => void (x.closed = { at: S.today(), reason }), { adCode: null })
  await S.log(req.member!, req.agency!.id, `Dossier classé sans suite : ${reason}`, { dealId: d.id })
  ok(res)
})
router.post('/agence/deals/:id/reopen', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  await S.patchDeal(d.id, (x) => void delete x.closed)
  await S.log(req.member!, req.agency!.id, 'Dossier rouvert', { dealId: d.id })
  ok(res)
})
router.put('/agence/deals/:id/owner', async (req, res) => {
  const { memberId } = z.object({ memberId: z.string() }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  const m = await prisma.agencyMember.findFirst({ where: { id: memberId, agencyId: req.agency!.id, revokedAt: null, acceptedAt: { not: null } } })
  if (!m) throw new HttpError(404, 'Conseiller introuvable.')
  await prisma.agencyDeal.update({ where: { id: d.id }, data: { memberId } })
  await S.log(req.member!, req.agency!.id, `Dossier confié à ${m.name}`, { dealId: d.id })
  ok(res)
})

for (const side of ['sellers', 'buyers'] as const) {
  const field = side === 'sellers' ? 'sellerIds' : 'buyerIds'
  router.post(`/agence/deals/:id/${side}`, async (req, res) => {
    const { clientId } = z.object({ clientId: z.string() }).parse(req.body)
    const [d, c] = await Promise.all([S.ownDeal(req.agency!.id, id(req)), S.ownClient(req.agency!.id, clientId)])
    if (side === 'buyers' && d.sellerIds.includes(c.id)) throw new HttpError(400, 'Cette personne est déjà le vendeur.')
    if (!d[field].includes(c.id)) await prisma.agencyDeal.update({ where: { id: d.id }, data: { [field]: { push: c.id } } })
    await S.log(req.member!, req.agency!.id, `${side === 'sellers' ? 'Vendeur' : 'Acquéreur'} ajouté : ${c.name}`, { dealId: d.id, clientId: c.id })
    ok(res)
  })
  router.delete(`/agence/deals/:id/${side}/:clientId`, async (req, res) => {
    const d = await S.ownDeal(req.agency!.id, id(req))
    const x = S.dealData(d)
    if (side === 'sellers' ? x.mandate?.signedAt : x.compromise?.signedAt) throw new HttpError(409, side === 'sellers' ? 'Le mandat est signé : le vendeur ne change plus.' : 'Le compromis est signé : l’acquéreur ne change plus.')
    await prisma.agencyDeal.update({ where: { id: d.id }, data: { [field]: d[field].filter((v) => v !== id(req, 'clientId')) } })
    await S.log(req.member!, req.agency!.id, side === 'sellers' ? 'Vendeur retiré' : 'Acquéreur retiré', { dealId: d.id })
    ok(res)
  })
}

// Estimation : ventes réelles autour du bien
router.get('/agence/deals/:id/market', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  const f = A.propertyFacts(S.dealData(d))
  if (!f.inseeCode) throw new HttpError(400, 'Choisissez l’adresse du bien dans la liste proposée : elle donne la commune.')
  if (!f.surface) throw new HttpError(400, 'Indiquez la surface du bien.')
  if (f.kind !== 'APARTMENT' && f.kind !== 'HOUSE') throw new HttpError(400, 'Les ventes comparables existent pour les appartements et les maisons.')
  let sales: A.Sale[]
  try {
    sales = await salesOf(f.inseeCode)
  } catch (e) {
    console.warn('[dvf]', (e as Error).message)
    throw new HttpError(503, 'Le fichier des ventes de l’État ne répond pas. Réessayez dans un instant.')
  }
  ok(res, { total: sales.length, result: A.estimateFromSales(sales, { kind: f.kind, surface: f.surface, lat: f.lat, lon: f.lon }) })
})

// Mandat
router.post('/agence/deals/:id/mandate/generate', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  const x = S.dealData(d)
  const m = x.mandate ?? {}
  const need = [!d.sellerIds.length && 'le vendeur', !A.propertyFacts(x).address && 'l’adresse du bien', !m.priceCents && 'le prix de vente', (m.feesCents ?? null) === null && 'les honoraires', !m.months && 'la durée', !m.type && 'le type de mandat'].filter(Boolean)
  if (need.length) throw new HttpError(400, `Il manque ${need.join(', ')}.`)
  if ((m.feesCents ?? 0) >= m.priceCents) throw new HttpError(400, 'Les honoraires dépassent le prix de vente.')
  if (!m.number) {
    const number = await S.nextNumber(req.agency!.id, 'mandateSeq')
    await S.patchDeal(d.id, (y) => void ((y.mandate ??= {}).number ??= number))
    await S.log(req.member!, req.agency!.id, `Mandat n° ${number} inscrit au registre`, { dealId: d.id })
  }
  ok(res)
})
router.post('/agence/deals/:id/mandate/sign', async (req, res) => {
  const b = z.object({ date: pastDate, fileId: z.string().nullish() }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  const m = S.dealData(d).mandate
  if (!m?.number) throw new HttpError(409, 'Générez d’abord le mandat.')
  if (m.signedAt) throw new HttpError(409, 'Le mandat est déjà signé.')
  if (b.fileId && !(await prisma.agencyFile.count({ where: { id: b.fileId, dealId: d.id, agencyId: req.agency!.id } }))) throw new HttpError(404, 'Fichier introuvable.')
  await S.patchDeal(d.id, (x) => void Object.assign(x.mandate!, { signedAt: b.date, fileId: b.fileId ?? null }))
  await S.log(req.member!, req.agency!.id, 'Mandat signé', { dealId: d.id, data: { priceCents: m.priceCents, feesCents: m.feesCents } })
  ok(res)
})
router.post('/agence/deals/:id/mandate/amend', async (req, res) => {
  const b = z.object({ date: pastDate, priceCents: cents.min(100) }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  const m = S.dealData(d).mandate
  if (!m?.signedAt || !['AVAILABLE', 'OFFER'].includes(d.status)) throw new HttpError(409, 'Un avenant modifie un mandat signé, avant le compromis.')
  if (b.date < m.signedAt) throw new HttpError(400, 'L’avenant ne peut pas précéder le mandat.')
  if (b.priceCents <= (m.feesCents ?? 0)) throw new HttpError(400, 'Le prix doit dépasser les honoraires.')
  await S.patchDeal(d.id, (x) => void (x.mandate!.amendments = [...(x.mandate!.amendments ?? []), b]))
  await S.log(req.member!, req.agency!.id, `Avenant : nouveau prix ${D.eur(b.priceCents)}`, { dealId: d.id, data: b })
  ok(res)
})

// Questionnaire de conformité
router.put('/agence/deals/:id/kyc/:clientId', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  const cid = id(req, 'clientId')
  if (![...d.sellerIds, ...d.buyerIds].includes(cid)) throw new HttpError(404, 'Client introuvable dans ce dossier.')
  const raw = (req.body ?? {}) as Json
  const signature = raw.signature === undefined ? undefined : raw.signature === null ? null : png.parse(raw.signature)
  const v = clean({ ...raw, signature: undefined })
  for (const k of ['validatedAt', 'validatedBy', 'signedAt', 'missing', 'vigilance', 'signature']) delete v[k]
  await S.patchDeal(d.id, (x) => {
    const old = x.kyc?.[cid] ?? {}
    if (old.validatedAt) throw new HttpError(409, 'Ce questionnaire est validé : il ne change plus.')
    x.kyc = { ...x.kyc, [cid]: { ...old, ...v, role: d.sellerIds.includes(cid) ? 'SELLER' : 'BUYER', ...(signature !== undefined ? { signature, signedAt: signature ? S.today() : null } : {}) } }
  })
  ok(res)
})
router.post('/agence/deals/:id/kyc/:clientId/validate', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  const cid = id(req, 'clientId')
  const k = S.dealData(d).kyc?.[cid]
  if (!k) throw new HttpError(400, 'Remplissez d’abord le questionnaire.')
  const need = A.KYC_REQUIRED.filter(([f]) => !k[f]).map(([, l]) => l)
  if (!k.signature) need.push('la signature du client')
  if (need.length) throw new HttpError(400, `Il manque ${need.join(', ')}.`)
  await S.patchDeal(d.id, (x) => void Object.assign(x.kyc![cid], { validatedAt: S.today(), validatedBy: req.member!.name }))
  await S.log(req.member!, req.agency!.id, 'Questionnaire de conformité validé', { dealId: d.id, clientId: cid })
  ok(res)
})

// Annonce
router.get('/agence/deals/:id/ad/draft', async (req, res) => ok(res, A.draftAd(S.dealData(await S.ownDeal(req.agency!.id, id(req))))))
router.post('/agence/deals/:id/ad/publish', async (req, res) => {
  S.requireEmail(req)
  const d = await S.ownDeal(req.agency!.id, id(req))
  const x = S.dealData(d)
  if (d.status !== 'AVAILABLE') throw new HttpError(409, 'L’annonce se publie une fois le mandat signé et tant que le bien est disponible.')
  if (x.offMarket) throw new HttpError(409, 'Ce bien est en vente discrète.')
  const legal = A.adLegal(x, S.asData(req.agency!.data))
  const need = [!x.ad?.hook && 'l’accroche', !x.ad?.description && 'la description', ...legal.missing].filter(Boolean)
  if (need.length) throw new HttpError(400, `Avant de publier, il manque ${need.join(', ')}.`)
  const code = d.adCode ?? newToken().slice(0, 14).replace(/[^A-Za-z0-9]/g, 'x')
  await prisma.agencyDeal.update({ where: { id: d.id }, data: { adCode: code } })
  if (!d.adCode) await S.log(req.member!, req.agency!.id, 'Annonce mise en ligne', { dealId: d.id })
  ok(res, { url: S.adUrl(code) })
})
router.post('/agence/deals/:id/ad/unpublish', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  await prisma.agencyDeal.update({ where: { id: d.id }, data: { adCode: null } })
  await S.log(req.member!, req.agency!.id, 'Annonce retirée', { dealId: d.id })
  ok(res)
})

// Compte rendu
router.get('/agence/deals/:id/report', async (req, res) => ok(res, { text: await S.reportText(await S.ownDeal(req.agency!.id, id(req))) }))
router.post('/agence/deals/:id/report/send', async (req, res) => {
  S.requireEmail(req)
  const d = await S.ownDeal(req.agency!.id, id(req))
  if (!A.mandateSigned(S.dealData(d))) throw new HttpError(409, 'Faites d’abord signer le mandat.')
  ok(res, { sent: await S.sendReport(req.agency!, req.member!, d, null) })
})

// Acquéreurs potentiels
router.get('/agence/deals/:id/matches', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  const x = S.dealData(d)
  const [clients, sent] = await Promise.all([prisma.agencyClient.findMany({ where: { agencyId: req.agency!.id }, orderBy: { updatedAt: 'desc' } }), prisma.agencyMessage.findMany({ where: { dealId: d.id, kind: 'PROPOSAL' }, orderBy: { sentAt: 'desc' } })])
  ok(res, clients.filter((c) => !d.sellerIds.includes(c.id)).map((c) => {
    const data = S.asData(c.data)
    const hit = ((data.searches ?? []) as A.SearchProfile[]).find((p) => A.matches(p, x))
    return hit ? { id: c.id, name: c.name, email: c.email, phone: c.phone, memberId: c.memberId, investor: Boolean(data.investor), consent: data.consent?.communications !== false, search: hit.label ?? 'Recherche', updatedAt: c.updatedAt, sentAt: sent.find((m) => m.clientId === c.id)?.sentAt ?? null } : null
  }).filter(Boolean))
})

// Compromis et acte
router.post('/agence/deals/:id/compromise/create', async (req, res) => {
  const d = await S.ownDeal(req.agency!.id, id(req))
  const x = S.dealData(d)
  const offer = await prisma.agencyOffer.findFirst({ where: { dealId: d.id, status: 'ACCEPTED' }, orderBy: { decidedAt: 'desc' } })
  if (!A.mandateSigned(x)) throw new HttpError(409, 'Faites d’abord signer le mandat.')
  if (!offer) throw new HttpError(409, 'Acceptez d’abord une offre : elle donne l’acquéreur et le prix.')
  if (x.compromise?.createdAt) return ok(res)
  const o = S.asData(offer.data)
  await S.patchDeal(d.id, (y) => {
    y.compromise = {
      ...y.compromise,
      createdAt: S.today(), priceCents: offer.amountCents, feesCents: y.mandate?.feesCents ?? 0,
      financing: { contributionCents: o.contributionCents ?? null, loanCents: o.loanCents ?? null },
      conditions: y.compromise?.conditions ?? [...(o.loanCents ? [{ id: randomUUID(), label: 'Obtention du prêt de l’acquéreur', dueAt: A.addDays(S.today(), 60) }] : []), { id: randomUUID(), label: 'Absence d’exercice d’un droit de préemption', dueAt: A.addDays(S.today(), 60) }],
    }
  }, { adCode: null, buyerIds: d.buyerIds.length ? d.buyerIds : [offer.clientId] })
  await S.log(req.member!, req.agency!.id, 'Compromis préparé', { dealId: d.id, data: { priceCents: offer.amountCents } })
  ok(res)
})
router.post('/agence/deals/:id/compromise/sign', async (req, res) => {
  const b = z.object({ date: pastDate, fileId: z.string().nullish() }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  const c = S.dealData(d).compromise
  if (!c?.createdAt || c.signedAt) throw new HttpError(409, c?.signedAt ? 'Le compromis est déjà signé.' : 'Préparez d’abord le compromis.')
  if (b.fileId && !(await prisma.agencyFile.count({ where: { id: b.fileId, dealId: d.id, agencyId: req.agency!.id } }))) throw new HttpError(404, 'Fichier introuvable.')
  await S.patchDeal(d.id, (x) => void Object.assign(x.compromise!, { signedAt: b.date, fileId: b.fileId ?? null }))
  await S.log(req.member!, req.agency!.id, 'Compromis signé', { dealId: d.id, data: { priceCents: c.priceCents, feesCents: c.feesCents } })
  ok(res)
})
router.post('/agence/deals/:id/compromise/notify', async (req, res) => {
  const b = z.object({ date: pastDate }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  if (!S.dealData(d).compromise?.signedAt) throw new HttpError(409, 'Le compromis n’est pas signé.')
  await S.patchDeal(d.id, (x) => void Object.assign(x.compromise!, { notifiedAt: b.date, coolingOffEnd: A.coolingOffEnd(b.date) }))
  await S.log(req.member!, req.agency!.id, 'Compromis notifié à l’acquéreur', { dealId: d.id })
  ok(res)
})
router.post('/agence/deals/:id/compromise/cancel', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(2, 'Indiquez la raison.').max(500) }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  if (!S.dealData(d).compromise?.createdAt || d.status === 'SOLD') throw new HttpError(409, 'Aucun compromis à annuler.')
  await prisma.agencyOffer.updateMany({ where: { dealId: d.id, status: 'ACCEPTED' }, data: { status: 'WITHDRAWN' } })
  await S.patchDeal(d.id, (x) => {
    ;(x as Json).pastCompromises = [...((x as Json).pastCompromises ?? []), { ...x.compromise, cancelledAt: S.today(), reason }]
    delete x.compromise
    delete x.deed
  }, { buyerIds: [] })
  await S.log(req.member!, req.agency!.id, `Compromis annulé : ${reason}. Le bien est de nouveau disponible`, { dealId: d.id })
  ok(res)
})
router.post('/agence/deals/:id/deed/sign', async (req, res) => {
  const b = z.object({ date: pastDate }).parse(req.body)
  const d = await S.ownDeal(req.agency!.id, id(req))
  const c = S.dealData(d).compromise
  if (!c?.signedAt) throw new HttpError(409, 'Le compromis n’est pas signé.')
  if (b.date < c.signedAt) throw new HttpError(400, 'L’acte ne peut pas précéder le compromis.')
  await S.patchDeal(d.id, (x) => void ((x.deed ??= {}).signedAt = b.date))
  await S.log(req.member!, req.agency!.id, 'Acte authentique signé : bien vendu', { dealId: d.id, data: { priceCents: c.priceCents, feesCents: c.feesCents } })
  ok(res)
})

// ── Documents PDF ────────────────────────────────────────────────────────────

async function ctx(req: Request, dealId: string): Promise<D.DocContext> {
  const deal = await S.ownDeal(req.agency!.id, dealId)
  const member = (await prisma.agencyMember.findUnique({ where: { id: deal.memberId } })) ?? req.member!
  return { agency: req.agency!, member, deal }
}
router.get('/agence/deals/:id/doc/:name.pdf', async (req, res) => {
  const make = Object.hasOwn(D.DEAL_DOCS, id(req, 'name')) ? D.DEAL_DOCS[id(req, 'name')] : null
  if (!make) throw new HttpError(404, 'Document inconnu.')
  const c = await ctx(req, id(req))
  sendPdf(res, await D.renderAgencyPdf(await make(c)), `${id(req, 'name')}-${c.deal.ref}.pdf`)
})
router.get('/agence/deals/:id/kyc/:clientId.pdf', async (req, res) => {
  const c = await ctx(req, id(req))
  sendPdf(res, await D.renderAgencyPdf(await D.kycDoc(c, id(req, 'clientId'))), `conformite-${c.deal.ref}.pdf`)
})
const gainInput = z.object({ saleCents: cents, purchaseCents: cents.min(100, 'Indiquez le prix d’achat.'), years: z.number().int().min(0).max(100), feesCents: cents.nullish(), worksCents: cents.nullish(), mainHome: z.boolean().optional() })
router.post('/agence/deals/:id/gain', async (req, res) => {
  await S.ownDeal(req.agency!.id, id(req))
  ok(res, A.capitalGain(gainInput.parse(req.body)))
})
router.post('/agence/deals/:id/gain.pdf', async (req, res) => sendPdf(res, await D.renderAgencyPdf(await D.gainDoc(await ctx(req, id(req)), gainInput.parse(req.body))), 'plus-value.pdf'))
router.post('/agence/deals/:id/neighbours.pdf', async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(10, 'Écrivez votre lettre.').max(4000) }).parse(req.body)
  sendPdf(res, await D.renderAgencyPdf(await D.neighbourDoc(await ctx(req, id(req)), text)), 'courrier-voisinage.pdf')
})
router.get('/agence/register.pdf', async (req, res) => sendPdf(res, await D.renderAgencyPdf(await D.registerDoc(req.agency!)), 'registre-des-mandats.pdf'))

// ── Fichiers ─────────────────────────────────────────────────────────────────

router.post('/agence/files', upload.array('files', 10), async (req, res) => {
  const b = z.object({ category: z.enum(['PHOTO', 'TRANSACTION', 'COPRO', 'RENTAL', 'INVOICE', 'CLIENT']), dealId: z.string().optional(), clientId: z.string().optional() }).parse(req.body)
  if (b.dealId) await S.ownDeal(req.agency!.id, b.dealId)
  if (b.clientId) await S.ownClient(req.agency!.id, b.clientId)
  if (!b.dealId && !b.clientId) throw new HttpError(400, 'Choisissez un dossier ou un client.')
  const list = (req.files ?? []) as Express.Multer.File[]
  if (!list.length) throw new HttpError(400, 'Choisissez un fichier.')
  const out: Awaited<ReturnType<typeof S.storeAgencyFile>>[] = []
  for (const f of list) out.push(await S.storeAgencyFile(req, f, b))
  if (b.category === 'PHOTO' && b.dealId) await S.patchDeal(b.dealId, (x) => void (x.photos = [...(x.photos ?? []), ...out.map((f) => f.id)]))
  await S.log(req.member!, req.agency!.id, b.category === 'PHOTO' ? `${out.length} photo${out.length > 1 ? 's' : ''} ajoutée${out.length > 1 ? 's' : ''}` : `Document ajouté : ${out.map((f) => f.name).join(', ').slice(0, 200)}`, b)
  ok(res, out)
})
router.get('/agence/files/:id', async (req, res) => {
  const f = await prisma.agencyFile.findFirst({ where: { id: id(req), agencyId: req.agency!.id } })
  if (!f) throw new HttpError(404, 'Fichier introuvable.')
  res.setHeader('Content-Type', f.mimeType)
  res.setHeader('Content-Disposition', `inline; filename="${fileSlug(f.name.replace(/\.\w+$/, ''))}.${f.mimeType === 'application/pdf' ? 'pdf' : 'jpg'}"`)
  res.setHeader('Cache-Control', 'private, max-age=3600')
  res.send(Buffer.from(f.data))
})
router.delete('/agence/files/:id', async (req, res) => {
  const f = await prisma.agencyFile.findFirst({ where: { id: id(req), agencyId: req.agency!.id }, select: { id: true, dealId: true, name: true, category: true } })
  if (!f) throw new HttpError(404, 'Fichier introuvable.')
  if (f.dealId) {
    const x = S.dealData(await S.ownDeal(req.agency!.id, f.dealId))
    if (x.mandate?.fileId === f.id || x.compromise?.fileId === f.id) throw new HttpError(409, 'C’est l’exemplaire signé : il ne se supprime pas.')
    await S.patchDeal(f.dealId, (y) => {
      y.photos = (y.photos ?? []).filter((p) => p !== f.id)
      if (y.ad?.photos) y.ad.photos = y.ad.photos.filter((p: string) => p !== f.id)
      if (y.poster?.photo === f.id) y.poster.photo = null
      for (const g of y.diagnostics ?? []) if (g.fileId === f.id) g.fileId = null
    })
  }
  await prisma.agencyFile.delete({ where: { id: f.id } })
  await S.log(req.member!, req.agency!.id, f.category === 'PHOTO' ? 'Photo supprimée' : `Document supprimé : ${f.name}`, { dealId: f.dealId })
  ok(res)
})

// ── Messages ─────────────────────────────────────────────────────────────────

router.post('/agence/messages', async (req, res) => {
  S.requireEmail(req)
  const b = z.object({ clientIds: z.array(z.string()).min(1, 'Choisissez au moins un destinataire.').max(50, '50 destinataires au plus à la fois.'), subject: z.string().trim().min(2, 'Écrivez l’objet.').max(200), body: z.string().trim().min(2, 'Écrivez le message.').max(6000), kind: z.enum(['MESSAGE', 'PROPOSAL', 'DOCUMENT']).default('MESSAGE'), dealId: z.string().nullish(), dealIds: z.array(z.string()).max(10).optional(), attach: z.string().nullish() }).parse(req.body)
  const deal = b.dealId ? await S.ownDeal(req.agency!.id, b.dealId) : null
  const clients = await prisma.agencyClient.findMany({ where: { agencyId: req.agency!.id, id: { in: b.clientIds } } })
  const refused: string[] = []
  const attachments = []
  if (b.attach) {
    if (!deal || !['estimation', 'mandat', 'fiche-commerciale', 'compromis', 'fiche-liaison'].includes(b.attach)) throw new HttpError(400, 'Ce document ne s’envoie pas.')
    attachments.push({ filename: `${b.attach}-${deal.ref}.pdf`, content: await D.renderAgencyPdf(await D.DEAL_DOCS[b.attach]({ agency: req.agency!, member: S.signer(req.member!, req.agency!), deal })), contentType: 'application/pdf' })
  }
  const listed = b.dealIds?.length ? await prisma.agencyDeal.findMany({ where: { agencyId: req.agency!.id, id: { in: b.dealIds } } }) : []
  const lines = listed.map((d) => `• ${[A.propertyFacts(S.dealData(d)).kindLabel, A.propertyFacts(S.dealData(d)).city, D.eur(A.dealPrice(S.dealData(d)))].join(', ')} (réf. ${d.ref})${d.adCode ? ` : ${S.adUrl(d.adCode)}` : ''}`)
  let sent = 0
  for (const c of clients) {
    if (!c.email) { refused.push(`${c.name} : pas d’adresse email`); continue }
    if (b.kind === 'PROPOSAL' && S.asData(c.data).consent?.communications === false) { refused.push(`${c.name} : ne souhaite pas être contacté`); continue }
    const vars = { client: c.name, conseiller: S.signer(req.member!, req.agency!).name, agence: req.agency!.name, bien: deal ? A.propertyFacts(S.dealData(deal)).address : '' }
    try {
      await S.sendAgencyEmail({ agency: req.agency!, member: S.signer(req.member!, req.agency!), to: c.email, subject: A.fill(b.subject, vars), body: [A.fill(b.body, vars), lines.join('\n')].filter(Boolean).join('\n\n'), kind: b.kind, dealId: deal?.id, clientId: c.id, attachments, cta: b.kind === 'PROPOSAL' && deal?.adCode ? { label: 'Voir le bien', url: S.adUrl(deal.adCode) } : undefined })
      sent++
    } catch (e) {
      if (e instanceof HttpError && e.status === 429) throw e
      refused.push(`${c.name} : envoi impossible`)
    }
  }
  if (sent) await S.log(req.member!, req.agency!.id, `Email envoyé à ${sent} personne${sent > 1 ? 's' : ''} : ${b.subject}`.slice(0, 250), { dealId: deal?.id, clientId: clients.length === 1 ? clients[0].id : null })
  ok(res, { sent, refused })
})
/** SMS : écrit et envoyé depuis le téléphone du conseiller. Bailio en garde seulement la trace. */
router.post('/agence/messages/sms', async (req, res) => {
  const b = z.object({ clientId: z.string(), dealId: z.string().nullish() }).parse(req.body)
  const c = await S.ownClient(req.agency!.id, b.clientId)
  if (b.dealId) await S.ownDeal(req.agency!.id, b.dealId)
  if (!c.phone) throw new HttpError(400, 'Ce client n’a pas de numéro de téléphone.')
  await prisma.agencyMessage.create({ data: { agencyId: req.agency!.id, dealId: b.dealId ?? null, clientId: c.id, to: c.phone, subject: 'SMS ouvert dans le téléphone', kind: 'MESSAGE', method: 'SMS' } })
  ok(res)
})

// ── Clients ──────────────────────────────────────────────────────────────────

const clientBody = z.object({ email: optEmail, phone: z.string().trim().max(30).nullish(), data: z.record(z.string(), z.unknown()) })
router.get('/agence/clients', async (req, res) => {
  const [clients, deals] = await Promise.all([prisma.agencyClient.findMany({ where: { agencyId: req.agency!.id }, orderBy: { updatedAt: 'desc' } }), allDeals(req.agency!.id)])
  ok(res, clients.map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, memberId: c.memberId, kind: S.asData(c.data).kind ?? 'PERSON', priority: S.asData(c.data).priority ?? 'Moyenne', investor: Boolean(S.asData(c.data).investor), consent: S.asData(c.data).consent?.communications !== false, status: S.clientStatus(c, deals), createdAt: c.createdAt, updatedAt: c.updatedAt })))
})
router.post('/agence/clients', async (req, res) => {
  const b = clientBody.parse(req.body)
  const data = clean(b.data)
  const name = S.clientName(data)
  if (!name) throw new HttpError(400, data.kind === 'COMPANY' ? 'Indiquez le nom de la société.' : 'Indiquez le nom du client.')
  const c = await prisma.agencyClient.create({ data: { agencyId: req.agency!.id, memberId: req.member!.id, name: name.slice(0, 200), email: b.email || null, phone: b.phone || null, data } })
  await S.log(req.member!, req.agency!.id, 'Fiche client créée', { clientId: c.id })
  ok(res, { id: c.id, name: c.name })
})
router.get('/agence/clients/:id', async (req, res) => {
  const agencyId = req.agency!.id
  const c = await S.ownClient(agencyId, id(req))
  const [deals, names, visits, offers, events, messages, files] = await Promise.all([
    allDeals(agencyId), S.namesOf(agencyId),
    prisma.agencyAppointment.findMany({ where: { agencyId, clientId: c.id }, orderBy: { startsAt: 'desc' } }),
    prisma.agencyOffer.findMany({ where: { agencyId, clientId: c.id }, orderBy: { createdAt: 'desc' } }),
    prisma.agencyEvent.findMany({ where: { agencyId, clientId: c.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.agencyMessage.findMany({ where: { agencyId, clientId: c.id }, orderBy: { sentAt: 'desc' }, take: 100 }),
    prisma.agencyFile.findMany({ where: { agencyId, clientId: c.id }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, category: true, mimeType: true, sizeBytes: true, createdAt: true } }),
  ])
  const by = new Map(deals.map((d) => [d.id, d]))
  const data = S.asData(c.data)
  const sum = (d: AgencyDeal) => S.dealSummary(d, names, req.member!.id)
  const profiles = (data.searches ?? []) as A.SearchProfile[]
  const cart = (data.cart ?? []) as string[]
  ok(res, {
    ...publicClient(c),
    status: S.clientStatus(c, deals),
    selling: deals.filter((d) => d.sellerIds.includes(c.id)).map(sum),
    buying: deals.filter((d) => d.buyerIds.includes(c.id)).map(sum),
    cart: cart.map((x) => by.get(x)).filter((d): d is AgencyDeal => Boolean(d)).map(sum),
    suggestions: deals.filter((d) => d.status === 'AVAILABLE' && !d.sellerIds.includes(c.id) && !cart.includes(d.id) && profiles.some((p) => A.matches(p, S.dealData(d)))).map(sum),
    visits: visits.map((v) => apptView(v, names, by)),
    offers: offers.map((o) => ({ id: o.id, amountCents: o.amountCents, status: o.status, createdAt: o.createdAt, deal: by.get(o.dealId) ? { id: o.dealId, ref: by.get(o.dealId)!.ref, address: A.propertyFacts(S.dealData(by.get(o.dealId)!)).address } : null })),
    events, messages, files,
  })
})
router.put('/agence/clients/:id', async (req, res) => {
  const c = await S.ownClient(req.agency!.id, id(req))
  const b = clientBody.parse(req.body)
  const data = { ...S.asData(c.data), ...clean(b.data) }
  const name = S.clientName(data)
  if (!name) throw new HttpError(400, 'Indiquez le nom du client.')
  await prisma.agencyClient.update({ where: { id: c.id }, data: { name: name.slice(0, 200), email: b.email || null, phone: b.phone || null, data } })
  await S.log(req.member!, req.agency!.id, 'Informations modifiées', { clientId: c.id })
  ok(res)
})
/** Recherches, panier et demandes de prêt : gardés avec le client. */
router.put('/agence/clients/:id/:list', async (req, res) => {
  const list = id(req, 'list')
  if (!['searches', 'cart', 'loans', 'notes'].includes(list)) throw new HttpError(404, 'Rubrique inconnue.')
  const c = await S.ownClient(req.agency!.id, id(req))
  const v = body(req).value
  if (!Array.isArray(v)) throw new HttpError(400, 'Saisie illisible. Rechargez la page.')
  await S.patchClient(c.id, (d) => void (d[list] = v))
  await S.log(req.member!, req.agency!.id, { searches: 'Recherche modifiée', cart: 'Panier modifié', loans: 'Demande de prêt modifiée', notes: 'Commentaire ajouté' }[list]!, { clientId: c.id })
  ok(res)
})
router.delete('/agence/clients/:id', async (req, res) => {
  const c = await S.ownClient(req.agency!.id, id(req))
  const used = await prisma.agencyDeal.count({ where: { agencyId: req.agency!.id, OR: [{ sellerIds: { has: c.id } }, { buyerIds: { has: c.id } }] } })
  if (used || (await prisma.agencyOffer.count({ where: { clientId: c.id } }))) throw new HttpError(409, 'Ce client figure dans une vente : retirez-le d’abord du dossier.')
  await prisma.$transaction([prisma.agencyAppointment.deleteMany({ where: { clientId: c.id } }), prisma.agencyFile.deleteMany({ where: { clientId: c.id } }), prisma.agencyEvent.deleteMany({ where: { clientId: c.id } }), prisma.agencyMessage.deleteMany({ where: { clientId: c.id } }), prisma.agencyProspect.updateMany({ where: { clientId: c.id }, data: { clientId: null } }), prisma.agencyClient.delete({ where: { id: c.id } })])
  ok(res)
})

// ── Prospects ────────────────────────────────────────────────────────────────

router.get('/agence/prospects', async (req, res) => ok(res, await prisma.agencyProspect.findMany({ where: { agencyId: req.agency!.id }, orderBy: { updatedAt: 'desc' } })))
router.post('/agence/prospects', async (req, res) => {
  const b = z.object({ kind: z.enum(['BUYER', 'SELLER']), name: z.string().trim().min(2, 'Indiquez son nom.').max(120), email: optEmail, phone: z.string().trim().max(30).nullish(), source: z.string().trim().max(60).default('Agence'), data: z.record(z.string(), z.unknown()).optional() }).parse(req.body)
  const p = await prisma.agencyProspect.create({ data: { agencyId: req.agency!.id, memberId: req.member!.id, kind: b.kind, name: b.name, email: b.email || null, phone: b.phone || null, source: b.source, data: clean(b.data ?? {}) } })
  await S.log(req.member!, req.agency!.id, 'Prospect ajouté', { prospectId: p.id })
  ok(res, { id: p.id })
})
const ownProspect = async (req: Request) => {
  const p = await prisma.agencyProspect.findFirst({ where: { id: id(req), agencyId: req.agency!.id } })
  if (!p) throw new HttpError(404, 'Prospect introuvable.')
  return p
}
router.get('/agence/prospects/:id', async (req, res) => {
  const p = await ownProspect(req)
  const d = p.dealId ? await prisma.agencyDeal.findFirst({ where: { id: p.dealId, agencyId: req.agency!.id } }) : null
  ok(res, { ...p, deal: d ? { id: d.id, ref: d.ref, address: A.propertyFacts(S.dealData(d)).address } : null, events: await prisma.agencyEvent.findMany({ where: { prospectId: p.id }, orderBy: { createdAt: 'desc' } }) })
})
router.put('/agence/prospects/:id', async (req, res) => {
  const p = await ownProspect(req)
  const b = body(req)
  await prisma.agencyProspect.update({ where: { id: p.id }, data: { data: { ...S.asData(p.data), ...(b.data ?? {}) } } })
  if (b.action) await S.log(req.member!, req.agency!.id, String(b.action).slice(0, 300), { prospectId: p.id })
  ok(res)
})
router.post('/agence/prospects/:id/convert', async (req, res) => {
  const p = await ownProspect(req)
  if (p.status === 'CONVERTED' && p.clientId) return ok(res, { clientId: p.clientId })
  const parts = p.name.trim().split(/\s+/)
  const x = S.asData(p.data)
  const c = await prisma.agencyClient.create({
    data: { agencyId: req.agency!.id, memberId: p.memberId, name: p.name, email: p.email, phone: p.phone, data: { kind: 'PERSON', firstName: parts.length > 1 ? parts[0] : '', lastName: parts.length > 1 ? parts.slice(1).join(' ') : p.name, origin: p.source, priority: 'Moyenne', consent: { communications: true }, ...(p.kind === 'BUYER' ? { searches: [{ id: randomUUID(), label: 'Première recherche', active: true, ...x.search }], cart: p.dealId ? [p.dealId] : [] } : {}) } },
  })
  await prisma.agencyProspect.update({ where: { id: p.id }, data: { status: 'CONVERTED', clientId: c.id } })
  await S.log(req.member!, req.agency!.id, 'Devenu client', { prospectId: p.id, clientId: c.id })
  ok(res, { clientId: c.id })
})
router.post('/agence/prospects/:id/drop', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().max(300).optional() }).parse(req.body ?? {})
  const p = await ownProspect(req)
  await prisma.agencyProspect.update({ where: { id: p.id }, data: { status: p.status === 'DROPPED' ? 'TODO' : 'DROPPED' } })
  await S.log(req.member!, req.agency!.id, p.status === 'DROPPED' ? 'Repris' : `Classé sans suite${reason ? ` : ${reason}` : ''}`, { prospectId: p.id })
  ok(res)
})

// ── Agenda : visites, rendez-vous, rappels ───────────────────────────────────

const apptBody = z.object({ kind: z.enum(['VISIT', 'ESTIMATE', 'SIGNING', 'MEETING', 'REMINDER']), title: z.string().trim().max(200).default(''), startsAt: z.iso.datetime({ offset: true, message: 'Indiquez la date et l’heure.' }), dealId: z.string().nullish(), clientId: z.string().nullish(), note: z.string().max(2000).optional() })
async function checkAppt(req: Request, b: z.infer<typeof apptBody>) {
  const d = b.dealId ? await S.ownDeal(req.agency!.id, b.dealId) : null
  if (b.clientId) await S.ownClient(req.agency!.id, b.clientId)
  if (b.kind === 'VISIT') {
    if (!d || !b.clientId) throw new HttpError(400, 'Choisissez le bien et le visiteur.')
    if (!A.mandateSigned(S.dealData(d))) throw new HttpError(409, 'Une visite demande un mandat signé.')
  }
}
const KIND_NAME: Record<string, string> = { VISIT: 'Visite', ESTIMATE: 'Rendez-vous d’estimation', SIGNING: 'Signature', MEETING: 'Rendez-vous', REMINDER: 'Rappel' }
router.get('/agence/appointments', async (req, res) => {
  const [rows, names, deals] = await Promise.all([prisma.agencyAppointment.findMany({ where: { agencyId: req.agency!.id }, orderBy: { startsAt: 'asc' } }), S.namesOf(req.agency!.id), allDeals(req.agency!.id)])
  const by = new Map(deals.map((d) => [d.id, d]))
  ok(res, rows.map((a) => apptView(a, names, by)))
})
router.post('/agence/appointments', async (req, res) => {
  const b = apptBody.parse(req.body)
  await checkAppt(req, b)
  const a = await prisma.agencyAppointment.create({ data: { agencyId: req.agency!.id, memberId: req.member!.id, kind: b.kind, title: b.title || KIND_NAME[b.kind], startsAt: new Date(b.startsAt), dealId: b.dealId ?? null, clientId: b.clientId ?? null, data: { note: b.note ?? '' } } })
  await S.log(req.member!, req.agency!.id, `${KIND_NAME[b.kind]} : ${new Date(b.startsAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })}`, { dealId: b.dealId, clientId: b.clientId })
  ok(res, { id: a.id })
})
const ownAppt = async (req: Request) => {
  const a = await prisma.agencyAppointment.findFirst({ where: { id: id(req), agencyId: req.agency!.id } })
  if (!a) throw new HttpError(404, 'Rendez-vous introuvable.')
  return a
}
router.put('/agence/appointments/:id', async (req, res) => {
  const a = await ownAppt(req)
  const b = z.object({ startsAt: z.iso.datetime({ offset: true }).optional(), title: z.string().trim().max(200).optional(), done: z.boolean().optional(), feedback: z.string().max(3000).optional(), interest: z.string().max(40).optional(), note: z.string().max(2000).optional() }).parse(req.body)
  const data = { ...S.asData(a.data), ...(b.feedback !== undefined ? { feedback: b.feedback } : {}), ...(b.interest !== undefined ? { interest: b.interest } : {}), ...(b.note !== undefined ? { note: b.note } : {}) }
  await prisma.agencyAppointment.update({ where: { id: a.id }, data: { ...(b.startsAt ? { startsAt: new Date(b.startsAt) } : {}), ...(b.title ? { title: b.title } : {}), ...(b.done !== undefined ? { doneAt: b.done ? new Date() : null } : {}), data } })
  if (b.done) await S.log(req.member!, req.agency!.id, `${KIND_NAME[a.kind]} : fait`, { dealId: a.dealId, clientId: a.clientId })
  ok(res)
})
router.post('/agence/appointments/:id/sign', async (req, res) => {
  const a = await ownAppt(req)
  const { signature } = z.object({ signature: png }).parse(req.body)
  if (a.kind !== 'VISIT') throw new HttpError(400, 'Seule une visite a un bon à signer.')
  await prisma.agencyAppointment.update({ where: { id: a.id }, data: { data: { ...S.asData(a.data), signature, signedAt: S.today() } } })
  await S.log(req.member!, req.agency!.id, 'Bon de visite signé', { dealId: a.dealId, clientId: a.clientId })
  ok(res)
})
router.get('/agence/appointments/:id.pdf', async (req, res) => {
  const a = await ownAppt(req)
  if (a.kind !== 'VISIT' || !a.dealId) throw new HttpError(404, 'Document introuvable.')
  sendPdf(res, await D.renderAgencyPdf(await D.visitDoc(await ctx(req, a.dealId), a)), 'bon-de-visite.pdf')
})
router.delete('/agence/appointments/:id', async (req, res) => {
  const a = await ownAppt(req)
  await prisma.agencyAppointment.delete({ where: { id: a.id } })
  await S.log(req.member!, req.agency!.id, `${KIND_NAME[a.kind]} annulé(e)`, { dealId: a.dealId, clientId: a.clientId })
  ok(res)
})

// ── Offres ───────────────────────────────────────────────────────────────────

router.post('/agence/offers', async (req, res) => {
  const b = z.object({ dealId: z.string(), clientId: z.string(), amountCents: cents.min(100, 'Indiquez le montant de l’offre.'), validUntil: isoDate.nullish(), contributionCents: cents.nullish(), loanCents: cents.nullish(), conditions: z.string().max(2000).optional() }).parse(req.body)
  const [d, c] = await Promise.all([S.ownDeal(req.agency!.id, b.dealId), S.ownClient(req.agency!.id, b.clientId)])
  if (d.status !== 'AVAILABLE') throw new HttpError(409, 'Une offre se dépose sur un bien disponible, mandat signé.')
  if (d.sellerIds.includes(c.id)) throw new HttpError(400, 'Le vendeur ne peut pas faire d’offre sur son bien.')
  const { dealId, clientId, amountCents, ...data } = b
  const o = await prisma.agencyOffer.create({ data: { agencyId: req.agency!.id, memberId: req.member!.id, dealId, clientId, amountCents, data } })
  await S.log(req.member!, req.agency!.id, `Offre de ${D.eur(amountCents)} reçue de ${c.name}`, { dealId, clientId })
  ok(res, { id: o.id })
})
router.post('/agence/offers/:id/decide', async (req, res) => {
  const { status } = z.object({ status: z.enum(['ACCEPTED', 'REFUSED', 'WITHDRAWN']) }).parse(req.body)
  const o = await prisma.agencyOffer.findFirst({ where: { id: id(req), agencyId: req.agency!.id } })
  if (!o) throw new HttpError(404, 'Offre introuvable.')
  const d = await S.ownDeal(req.agency!.id, o.dealId)
  if (S.dealData(d).compromise?.createdAt) throw new HttpError(409, 'Le compromis est préparé : annulez-le d’abord.')
  if (status === 'ACCEPTED') {
    // Une seule offre acceptée à la fois, même si deux conseillers cliquent en même temps.
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AgencyDeal" WHERE id = ${d.id} FOR UPDATE`
      if (await tx.agencyOffer.count({ where: { dealId: d.id, status: 'ACCEPTED', NOT: { id: o.id } } })) throw new HttpError(409, 'Une autre offre est déjà acceptée.')
      await tx.agencyOffer.update({ where: { id: o.id }, data: { status, decidedAt: new Date() } })
    })
  } else await prisma.agencyOffer.update({ where: { id: o.id }, data: { status, decidedAt: new Date() } })
  await S.patchDeal(d.id, () => undefined, status === 'ACCEPTED' ? { buyerIds: [o.clientId], adCode: null } : o.status === 'ACCEPTED' ? { buyerIds: [] } : {})
  await S.log(req.member!, req.agency!.id, `Offre de ${D.eur(o.amountCents)} ${{ ACCEPTED: 'acceptée', REFUSED: 'refusée', WITHDRAWN: 'retirée' }[status]}`, { dealId: d.id, clientId: o.clientId })
  ok(res)
})
router.get('/agence/offers/:id.pdf', async (req, res) => {
  const o = await prisma.agencyOffer.findFirst({ where: { id: id(req), agencyId: req.agency!.id } })
  if (!o) throw new HttpError(404, 'Offre introuvable.')
  sendPdf(res, await D.renderAgencyPdf(await D.offerDoc(await ctx(req, o.dealId), o)), 'offre-achat.pdf')
})

// ── Statistiques, fond de carte ──────────────────────────────────────────────

router.get('/agence/stats', async (req, res) => {
  const q = z.object({ from: isoDate, to: isoDate, member: z.string().optional() }).parse(req.query)
  if (q.from > q.to || Date.parse(q.to) - Date.parse(q.from) > 5 * 366 * 86_400_000) throw new HttpError(400, 'Choisissez une période de cinq ans au plus.')
  const deals = (await allDeals(req.agency!.id)).map((d) => ({ memberId: d.memberId, status: d.status as A.DealStatus, createdAt: d.createdAt.toISOString(), data: S.dealData(d) as DealData }))
  const members = await prisma.agencyMember.findMany({ where: { agencyId: req.agency!.id } })
  const seesPay = (m: { id: string }) => req.member!.role === 'DIRECTOR' || m.id === req.member!.id
  const m = members.find((x) => x.id === q.member)
  const hide = (s: A.Stats, x: { id: string }) => (seesPay(x) ? s : { ...s, payCents: null })
  ok(res, { stats: m ? hide(A.computeStats(deals, q.from, q.to, m), m) : A.computeStats(deals, q.from, q.to), members: members.map((x) => ({ id: x.id, name: x.name, stats: hide(A.computeStats(deals, q.from, q.to, x), x) })) })
})

/** Fond de carte de l'IGN, relayé par le serveur : le navigateur ne contacte aucun autre site. */
const tiles = new Map<string, Buffer>()
router.get('/agence/tiles/:z/:x/:y', async (req, res) => {
  const [tz, x, y] = [req.params.z, req.params.x, req.params.y].map(Number)
  if (![tz, x, y].every(Number.isInteger) || tz < 4 || tz > 18 || x < 0 || y < 0 || x >= 2 ** tz || y >= 2 ** tz) throw new HttpError(404, 'Carte introuvable.')
  const key = `${tz}/${x}/${y}`
  let b = tiles.get(key)
  if (!b) {
    try {
      const r = await fetch(`https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX=${tz}&TILECOL=${x}&TILEROW=${y}`, { signal: AbortSignal.timeout(8000) })
      if (!r.ok) throw new Error(String(r.status))
      b = Buffer.from(await r.arrayBuffer())
    } catch {
      throw new HttpError(502, 'Le fond de carte ne répond pas.')
    }
    tiles.set(key, b)
    if (tiles.size > 1500) tiles.delete(tiles.keys().next().value!)
  }
  res.setHeader('Content-Type', 'image/png')
  res.setHeader('Cache-Control', 'private, max-age=604800')
  res.send(b)
})

export default router
