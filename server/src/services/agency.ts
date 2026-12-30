import type { Agency, AgencyClient, AgencyDeal, AgencyMember, Prisma } from '@prisma/client'
import type { NextFunction, Request, Response } from 'express'
import sharp from 'sharp'
import { prisma } from '../db.js'
import { env } from '../env.js'
import { dealPrice, dealStatus, defaultSplit, mandateSigned, propertyFacts, reportDue, type DealData, type DealStatus, type Json } from '../domain/agency.js'
import { layout, sendEmail, type EmailAttachment } from '../lib/email.js'
import { HttpError } from '../lib/http.js'
import { allowPerKey } from '../lib/rateLimit.js'
import { isPdf } from '../routes/helpers.js'

declare module 'express-serve-static-core' {
  interface Request {
    agency?: Agency
    member?: AgencyMember
  }
}

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
export const asData = (v: unknown) => (v ?? {}) as Json
export const dealData = (d: { data: unknown }) => (d.data ?? {}) as DealData

/** Agence de la personne connectée : la dernière rejointe ou choisie. */
export const memberOf = (userId: string) => prisma.agencyMember.findFirst({ where: { userId, acceptedAt: { not: null }, revokedAt: null }, orderBy: { acceptedAt: 'desc' }, include: { agency: true } })

export async function requireMember(req: Request, _res: Response, next: NextFunction) {
  if (req.member) return next()
  const m = await memberOf(req.user!.id)
  if (!m) return next(new HttpError(403, 'Ouvrez d’abord votre espace.'))
  const { agency, ...member } = m
  req.agency = agency
  req.member = member
  next()
}

/** Envoyer un message ou publier une annonce engage quelqu'un : il faut une adresse confirmée (jamais pour consulter). */
export function requireEmail(req: Request) {
  if (!req.user!.emailVerifiedAt) throw new HttpError(403, 'Confirmez d’abord votre adresse email : c’est à elle que vos clients répondront.', { needEmail: true })
}

export async function ownDeal(agencyId: string, id: string): Promise<AgencyDeal> {
  const d = await prisma.agencyDeal.findFirst({ where: { id, agencyId } })
  if (!d) throw new HttpError(404, 'Dossier introuvable.')
  return d
}
export async function ownClient(agencyId: string, id: string): Promise<AgencyClient> {
  const c = await prisma.agencyClient.findFirst({ where: { id, agencyId } })
  if (!c) throw new HttpError(404, 'Client introuvable.')
  return c
}

export const log = (m: AgencyMember | null, agencyId: string, action: string, on: { dealId?: string | null; clientId?: string | null; prospectId?: string | null; data?: Json } = {}) =>
  prisma.agencyEvent.create({ data: { agencyId, actor: m?.name ?? 'Bailio', action, dealId: on.dealId ?? null, clientId: on.clientId ?? null, prospectId: on.prospectId ?? null, data: on.data as Prisma.InputJsonValue | undefined } })

/**
 * Modifie les données d'un dossier sans écraser une modification faite en même temps (ligne verrouillée), puis recalcule
 * son statut. `fn` modifie l'objet reçu.
 */
export async function patchDeal(id: string, fn: (d: DealData) => void | Promise<void>, extra: Prisma.AgencyDealUpdateInput = {}): Promise<AgencyDeal> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AgencyDeal" WHERE id = ${id} FOR UPDATE`
    const row = await tx.agencyDeal.findUniqueOrThrow({ where: { id } })
    const data = dealData(row)
    await fn(data)
    const accepted = await tx.agencyOffer.count({ where: { dealId: id, status: 'ACCEPTED' } })
    return tx.agencyDeal.update({ where: { id }, data: { ...extra, data: data as Prisma.InputJsonObject, status: dealStatus(data, accepted > 0) } })
  })
}
export async function patchClient(id: string, fn: (d: Json) => void): Promise<AgencyClient> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AgencyClient" WHERE id = ${id} FOR UPDATE`
    const row = await tx.agencyClient.findUniqueOrThrow({ where: { id } })
    const data = asData(row.data)
    fn(data)
    return tx.agencyClient.update({ where: { id }, data: { data: data as Prisma.InputJsonObject } })
  })
}

export const clientName = (d: Json) => (d.kind === 'COMPANY' ? String(d.company ?? '') : [d.firstName, d.lastName].filter(Boolean).join(' ')).trim()

// ── Résumés des listes ───────────────────────────────────────────────────────

export function dealSummary(d: AgencyDeal, names: Map<string, string>, memberId?: string) {
  const x = dealData(d)
  const f = propertyFacts(x)
  return {
    id: d.id,
    ref: d.ref,
    memberId: d.memberId,
    status: d.status as DealStatus,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    sellers: d.sellerIds.map((id) => ({ id, name: names.get(id) ?? '' })),
    buyers: d.buyerIds.map((id) => ({ id, name: names.get(id) ?? '' })),
    kycOk: d.sellerIds.length > 0 && d.sellerIds.every((id) => x.kyc?.[id]?.validatedAt),
    photo: x.photos?.[0] ?? null,
    property: f,
    availability: String((x.lots?.[0]?.features ?? {}).availability ?? ''),
    priceCents: dealPrice(x),
    estimate: x.estimate ? { date: x.estimate.date ?? null, priceCents: x.estimate.priceCents ?? null } : null,
    mandate: x.mandate ? { number: x.mandate.number ?? null, type: x.mandate.type ?? null, signedAt: x.mandate.signedAt ?? null, amendedAt: x.mandate.amendments?.at(-1)?.date ?? null } : null,
    offMarket: Boolean(x.offMarket),
    favorite: Boolean(memberId && x.favorites?.includes(memberId)),
    online: Boolean(d.adCode),
    compromise: x.compromise ? { createdAt: x.compromise.createdAt ?? null, signedAt: x.compromise.signedAt ?? null, conditions: x.compromise.conditions ?? [], coolingOffEnd: x.compromise.coolingOffEnd ?? null, fileId: x.compromise.fileId ?? null } : null,
    deed: x.deed ? { expectedAt: x.deed.expectedAt ?? null, signedAt: x.deed.signedAt ?? null } : null,
  }
}

export async function namesOf(agencyId: string): Promise<Map<string, string>> {
  return new Map((await prisma.agencyClient.findMany({ where: { agencyId }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
}

export type DealRow = Pick<AgencyDeal, 'sellerIds' | 'buyerIds' | 'status' | 'data'>

/** Statut du client, déduit de ses dossiers et de ses recherches. */
export function clientStatus(c: { id: string; data: unknown }, deals: DealRow[]): string {
  const sold = deals.filter((d) => d.sellerIds.includes(c.id))
  if (sold.some((d) => mandateSigned(dealData(d)) && !['SOLD', 'CLOSED'].includes(d.status))) return 'Vendeur en mandat'
  if (deals.some((d) => d.buyerIds.includes(c.id) && ['COMPROMISE', 'SIGNED'].includes(d.status))) return 'Acquéreur sous compromis'
  if (sold.some((d) => d.status === 'ESTIMATE')) return 'Vendeur en estimation'
  const searches = (asData(c.data).searches ?? []) as Json[]
  if (searches.some((s) => s.active !== false)) return 'Acquéreur en recherche'
  if (sold.some((d) => d.status === 'SOLD')) return 'Ancien vendeur'
  if (deals.some((d) => d.buyerIds.includes(c.id) && d.status === 'SOLD')) return 'Propriétaire'
  if (searches.length) return 'Acquéreur inactif'
  return 'Contact'
}

// ── Fichiers ─────────────────────────────────────────────────────────────────

const MAX_AGENCY_BYTES = 1_500 * 1024 * 1024
const MAX_TRIAL_BYTES = 150 * 1024 * 1024

export async function storeAgencyFile(req: Request, f: Express.Multer.File, to: { category: string; dealId?: string | null; clientId?: string | null }) {
  const agencyId = req.agency!.id
  const used = (await prisma.agencyFile.aggregate({ where: { agencyId }, _sum: { sizeBytes: true } }))._sum.sizeBytes ?? 0
  if (used + f.size > (req.user!.emailVerifiedAt ? MAX_AGENCY_BYTES : MAX_TRIAL_BYTES)) throw new HttpError(413, req.user!.emailVerifiedAt ? 'L’espace de fichiers de l’agence est plein.' : 'Confirmez votre adresse email pour ajouter plus de fichiers.')
  let data = f.buffer
  let mimeType = f.mimetype
  let name = f.originalname || 'fichier'
  if (mimeType === 'application/pdf') {
    if (!isPdf(data)) throw new HttpError(400, 'Ce fichier n’est pas un PDF valide.')
    if (to.category === 'PHOTO') throw new HttpError(400, 'Choisissez une photo (JPEG ou PNG).')
  } else if (/^image\/(jpeg|png|webp|heic|heif)$/.test(mimeType)) {
    try {
      data = await sharp(f.buffer, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()
    } catch {
      throw new HttpError(400, 'Cette image ne peut pas être lue. Essayez une autre photo.')
    }
    mimeType = 'image/jpeg'
    name = name.replace(/\.\w+$/, '') + '.jpg'
  } else throw new HttpError(400, 'Format non pris en charge. Utilisez une photo (JPEG, PNG) ou un PDF.')
  return prisma.agencyFile.create({ data: { agencyId, category: to.category, dealId: to.dealId ?? null, clientId: to.clientId ?? null, name: name.slice(0, 200), mimeType, sizeBytes: data.length, data: new Uint8Array(data) }, select: { id: true, name: true, category: true, mimeType: true, sizeBytes: true, createdAt: true } })
}

export async function photosAsDataUrls(agencyId: string, ids: string[], width = 900): Promise<string[]> {
  const rows = await prisma.agencyFile.findMany({ where: { agencyId, id: { in: ids }, mimeType: 'image/jpeg' } })
  const by = new Map(rows.map((r) => [r.id, r.data]))
  const out: string[] = []
  for (const id of ids) {
    const b = by.get(id)
    if (b) out.push(`data:image/jpeg;base64,${(await sharp(Buffer.from(b)).resize({ width, withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer()).toString('base64')}`)
  }
  return out
}

// ── Emails de l'agence ───────────────────────────────────────────────────────

export function agencyFooter(a: Agency, m?: AgencyMember | null): string[] {
  const d = asData(a.data)
  return [[m?.name, a.name].filter(Boolean).join(' · '), [d.address, m?.phone ?? d.phone].filter(Boolean).join(' · '), d.cardNumber ? `Carte professionnelle n° ${d.cardNumber}` : '', 'Pour ne plus recevoir ces messages, répondez STOP.'].filter(Boolean)
}

export async function sendAgencyEmail(i: { agency: Agency; member: AgencyMember | null; to: string; subject: string; body: string; kind: string; dealId?: string | null; clientId?: string | null; cta?: { label: string; url: string }; attachments?: EmailAttachment[]; auto?: boolean }) {
  allowPerKey('agency-mail', i.agency.id, 300, 24 * 60, 'Votre agence a envoyé beaucoup d’emails aujourd’hui. Réessayez demain.')
  const mail = layout({ title: i.subject, paragraphs: i.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean), brand: i.agency.name, footer: agencyFooter(i.agency, i.member), cta: i.cta })
  await sendEmail({ to: i.to, subject: i.subject, ...mail, replyTo: i.member?.email, attachments: i.attachments })
  await prisma.agencyMessage.create({ data: { agencyId: i.agency.id, dealId: i.dealId ?? null, clientId: i.clientId ?? null, to: i.to, subject: i.subject.slice(0, 300), kind: i.kind, method: i.auto ? 'AUTO' : 'EMAIL' } })
}

/** Compte rendu envoyé au vendeur : ce qui a été fait, chiffres à l'appui. */
export async function reportText(deal: AgencyDeal): Promise<string> {
  const d = dealData(deal)
  const [visits, offers, sent] = await Promise.all([
    prisma.agencyAppointment.findMany({ where: { dealId: deal.id, kind: 'VISIT' }, orderBy: { startsAt: 'desc' } }),
    prisma.agencyOffer.count({ where: { dealId: deal.id } }),
    prisma.agencyMessage.count({ where: { dealId: deal.id, kind: 'PROPOSAL' } }),
  ])
  const n = (v: number, one: string, many = `${one}s`) => `${v} ${v > 1 ? many : one}`
  const portals = ((d.ad?.portals ?? []) as Json[]).filter((p) => p.online)
  const lines = [
    `• Annonce : ${deal.adCode || portals.length ? `en ligne sur ${[deal.adCode ? 'notre page' : '', ...portals.map((p) => p.name)].filter(Boolean).join(', ')}` : 'en préparation'}`,
    `• Acquéreurs contactés : ${sent}`,
    `• ${n(visits.filter((v) => v.doneAt).length, 'visite faite', 'visites faites')}, ${n(visits.filter((v) => !v.doneAt && v.startsAt > new Date()).length, 'visite prévue', 'visites prévues')}`,
    `• ${n(offers, 'offre reçue', 'offres reçues')}`,
    `• Diagnostics : ${((d.diagnostics ?? []) as Json[]).filter((x) => x.doneAt).length} reçus, ${((d.diagnostics ?? []) as Json[]).filter((x) => !x.doneAt).length} en attente`,
  ]
  const said = visits.filter((v) => asData(v.data).feedback).slice(0, 5).map((v) => `• ${v.startsAt.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })} : ${String(asData(v.data).feedback).slice(0, 400)}`)
  return ['Bonjour,', `Voici où en est la vente de votre bien, ${propertyFacts(d).address}.`, lines.join('\n'), ...(said.length ? [`Retours des visites :\n${said.join('\n')}`] : []), d.report?.note ? String(d.report.note) : '', 'Une question ? Répondez simplement à cet email.'].filter(Boolean).join('\n\n')
}

export async function sendReport(agency: Agency, member: AgencyMember | null, deal: AgencyDeal, day: number | null): Promise<number> {
  const sellers = (await prisma.agencyClient.findMany({ where: { agencyId: agency.id, id: { in: deal.sellerIds } } })).filter((c) => c.email)
  if (!sellers.length) throw new HttpError(400, 'Le vendeur n’a pas d’adresse email dans sa fiche.')
  const body = await reportText(deal)
  for (const c of sellers) await sendAgencyEmail({ agency, member, to: c.email!, subject: 'Votre vente : le point', body, kind: 'REPORT', dealId: deal.id, clientId: c.id, auto: day !== null })
  await patchDeal(deal.id, (d) => {
    const r = (d.report ??= {})
    r.firstSentAt ??= today()
    r.sent = [...(r.sent ?? []), { day, at: today() }]
  })
  await log(member, agency.id, day === null ? 'Compte rendu envoyé au vendeur' : `Compte rendu automatique envoyé (J+${day})`, { dealId: deal.id })
  return sellers.length
}

/** Tâche quotidienne : comptes rendus automatiques et espaces d'essai abandonnés. */
export async function runAgencyDaily() {
  const t = today()
  for (const deal of await prisma.agencyDeal.findMany({ where: { status: 'AVAILABLE' }, include: { agency: true } })) {
    const day = reportDue(dealData(deal).report, deal.status as DealStatus, t)
    if (day === null) continue
    const member = await prisma.agencyMember.findUnique({ where: { id: deal.memberId } })
    await sendReport(deal.agency, member, deal, day).catch((e) => console.error('[compte rendu]', deal.id, (e as Error).message))
  }
  // Espace jamais relié à une adresse et sans visite depuis 60 jours : plus personne ne peut l'ouvrir, il est effacé.
  const limit = new Date(Date.now() - 60 * 86_400_000)
  const gone = await prisma.user.findMany({ where: { emailVerifiedAt: null, email: { endsWith: '@sans-email.invalid' }, createdAt: { lt: limit }, sessions: { none: { OR: [{ lastSeenAt: { gt: limit } }, { createdAt: { gt: limit } }] } } }, select: { id: true } })
  for (const u of gone) await deleteAccount(u.id)
}

/** Efface un compte ; ses agences partent avec lui s'il en était le dernier membre. */
export async function deleteAccount(userId: string) {
  const mine = await prisma.agencyMember.findMany({ where: { userId }, select: { agencyId: true } })
  await prisma.user.delete({ where: { id: userId } })
  for (const { agencyId } of mine) if (!(await prisma.agencyMember.count({ where: { agencyId, userId: { not: null }, revokedAt: null } }))) await prisma.agency.deleteMany({ where: { id: agencyId } })
}

export const newDealData = (memberId: string, kind = 'APARTMENT'): DealData => ({ lots: [{ id: 'principal', main: true, kind, address: {}, features: {}, rooms: [], outdoors: [] }], photos: [], split: defaultSplit(memberId) })

/** Référence unique, dans l'ordre : attribuée une seule fois. */
export async function nextNumber(agencyId: string, field: 'dealSeq' | 'mandateSeq'): Promise<number> {
  const a = await prisma.agency.update({ where: { id: agencyId }, data: { [field]: { increment: 1 } } })
  return a[field]
}

export const adUrl = (code: string) => `${env.CLIENT_URL}/annonce/${code}`

/** Qui signe un document ou un message : l'agence tant que le conseiller n'a pas écrit son nom (« Vous »). */
export const signer = (member: AgencyMember, agency: Agency): AgencyMember => (member.name === 'Vous' ? { ...member, name: agency.name } : member)
