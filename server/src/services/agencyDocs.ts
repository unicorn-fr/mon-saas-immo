import type { Agency, AgencyAppointment, AgencyClient, AgencyDeal, AgencyMember, AgencyOffer } from '@prisma/client'
import { prisma } from '../db.js'
import { DEAL_STATUS, KYC_REQUIRED, adLegal, capitalGain, dealPrice, mainLot, mandateDates, mandateFees, propertyFacts, splitAmounts, vigilance, type DealStatus, type Json } from '../domain/agency.js'
import { renderAgencyPdf, type AgencyDoc, type Block } from '../pdf/agency.js'
import { HttpError } from '../lib/http.js'
import { asData, clientName, dealData, photosAsDataUrls, today } from './agency.js'

/** Contenu de chaque document de l'agence. Rien n'est inventé : une information absente reste une ligne à compléter. */

const BLANK = '........................'
export const eur = (c: number | null | undefined) => (c === null || c === undefined ? BLANK : `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0 }).replace(/[\u202f\u00a0]/g, ' ')} €`)
export const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? '')) ? String(v).slice(0, 10).split('-').reverse().join('/') : BLANK)
const or = (v: unknown) => (v === null || v === undefined || v === '' ? BLANK : String(v))

const DRAFT = 'MODÈLE À FAIRE RELIRE PAR UN PROFESSIONNEL DU DROIT AVANT SIGNATURE'

export interface DocContext {
  agency: Agency
  member: AgencyMember
  deal: AgencyDeal
}

function head(a: Agency): AgencyDoc['agency'] {
  const d = asData(a.data)
  return {
    name: a.name,
    lines: [d.address, [d.phone, d.email].filter(Boolean).join(' · '), d.siren ? `SIREN ${d.siren}${d.rcs ? `, RCS ${d.rcs}` : ''}` : '', d.cardNumber ? `Carte professionnelle ${d.cardNumber}${d.cardIssuer ? `, délivrée par ${d.cardIssuer}` : ''}` : '', d.guarantee ? `Garantie financière : ${d.guarantee}` : ''].filter(Boolean),
  }
}

/** Identité complète d'une partie, comme dans un acte. */
function party(c: AgencyClient): string {
  const d = asData(c.data)
  if (d.kind === 'COMPANY') return `${or(d.company)}, ${or(d.companyForm)}, SIREN ${or(d.siren ?? String(d.siret ?? '').slice(0, 9))}, siège : ${or(d.address?.label)}, représentée par ${[d.firstName, d.lastName].filter(Boolean).join(' ') || BLANK}`
  return `${[d.civility, d.firstName, d.lastName].filter(Boolean).join(' ')}, né(e) le ${day(d.birthDate)} à ${or(d.birthPlace)}, de nationalité ${or(d.nationality)}, ${or(d.maritalStatus).toLowerCase()}, ${or(d.profession).toLowerCase()}, demeurant ${or(d.address?.label)}`
}

const clients = async (agencyId: string, ids: string[]) => {
  const rows = await prisma.agencyClient.findMany({ where: { agencyId, id: { in: ids } } })
  return ids.map((id) => rows.find((r) => r.id === id)).filter((x): x is AgencyClient => Boolean(x))
}

function designation(deal: AgencyDeal): Block[] {
  const d = dealData(deal)
  const x = mainLot(d).features ?? {}
  const f = propertyFacts(d)
  const cad = [x.cadPrefix, x.cadSection, x.cadNumber].filter(Boolean).join(' ')
  return [
    { t: 'rows', rows: [['Nature', f.kindLabel], ['Adresse', or(f.address)], ['Complément', mainLot(d).address?.extra], ['Surface', f.surface ? `${f.surface} m²` : null], ['Surface loi Carrez', x.carrez ? `${x.carrez} m²` : null], ['Pièces', f.rooms], ['Étage', x.floor], ['Année de construction', x.year], ['Référence cadastrale', cad], ['Copropriété', x.copro === 'Oui' ? `lot n° ${or(x.coproLot)}, ${or(x.coproLots)} lots, immatriculation ${or(x.coproNumber)}` : null], ['Classe DPE', f.dpe ? `${f.dpe} (gaz à effet de serre : ${or(f.ges)})` : null], ['Occupation', x.availability]] },
    ...((d.lots ?? []).length > 1 ? [{ t: 'list', items: (d.lots ?? []).filter((l) => !l.main).map((l) => `Avec : ${{ PARKING: 'stationnement', APARTMENT: 'appartement', HOUSE: 'maison', LAND: 'terrain' }[l.kind ?? ''] ?? 'lot'}${l.features?.surface ? ` de ${l.features.surface} m²` : ''}${l.features?.coproLot ? `, lot n° ${l.features.coproLot}` : ''}`) } as Block] : []),
    ...(mainLot(d).rooms?.length ? [{ t: 'p', text: `Composition : ${mainLot(d).rooms!.map((r) => `${r.type}${r.surface ? ` ${r.surface} m²` : ''}`).join(', ')}.` } as Block] : []),
  ]
}

async function estimation({ agency, member, deal }: DocContext): Promise<AgencyDoc> {
  const d = dealData(deal)
  const e = d.estimate ?? {}
  if (!e.priceCents) throw new HttpError(400, 'Indiquez d’abord le prix de vente estimé.')
  const photos = await photosAsDataUrls(agency.id, (d.photos ?? []).slice(0, 6), 600)
  const comps = (e.comparables ?? []) as Json[]
  return {
    title: 'Estimation de votre bien',
    subtitle: `${propertyFacts(d).address} · réalisée le ${day(e.date)} par ${member.name}`,
    agency: head(agency),
    blocks: [
      { t: 'photos', images: photos },
      { t: 'price', label: 'Prix de vente conseillé', value: eur(e.priceCents), sub: e.minCents && e.maxCents ? `Fourchette du marché : ${eur(e.minCents)} à ${eur(e.maxCents)}` : undefined },
      { t: 'section', text: 'Votre bien' },
      ...designation(deal),
      ...(e.reason ? ([{ t: 'section', text: 'Pourquoi ce prix' }, { t: 'p', text: String(e.reason) }] as Block[]) : []),
      ...(comps.length ? ([{ t: 'section', text: 'Ventes comparables' }, { t: 'table', columns: ['Date', 'Adresse', 'Surface', 'Prix', 'Prix au m²'], widths: [16, 36, 14, 18, 16], rows: comps.map((c) => [day(c.date), String(c.address ?? ''), `${c.surface} m²`, eur(c.priceCents), eur(Math.round(c.priceCents / c.surface / 100) * 100)]) }, { t: 'p', small: true, text: 'Source : ventes enregistrées par l’administration (Demandes de valeurs foncières, data.gouv.fr) et ventes ajoutées par l’agence.' }] as Block[]) : []),
      ...(((asData(agency.data).reviews ?? []) as Json[]).length ? ([{ t: 'section', text: 'Ce que disent nos clients' }, { t: 'list', items: ((asData(agency.data).reviews ?? []) as Json[]).slice(0, 4).map((r) => `« ${String(r.text ?? '')} » ${String(r.name ?? '')}`) }] as Block[]) : []),
      { t: 'p', small: true, text: 'Cette estimation est un avis de valeur donné par l’agence à la date indiquée. Ce n’est pas une expertise.' },
    ],
  }
}

async function mandat({ agency, member, deal }: DocContext): Promise<AgencyDoc> {
  const d = dealData(deal)
  const m = d.mandate ?? {}
  if (!m.number) throw new HttpError(400, 'Générez d’abord le mandat.')
  const a = asData(agency.data)
  const fees = mandateFees(m.priceCents, m.feesCents ?? 0, m.feesPayer)
  const type = m.type ?? 'SIMPLE'
  const label = { SIMPLE: 'Mandat simple de vente', EXCLUSIVE: 'Mandat exclusif de vente', SEMI: 'Mandat semi-exclusif de vente' }[type as string]!
  const sellers = await clients(agency.id, deal.sellerIds)
  const dates = mandateDates(m)
  const amendments = (m.amendments ?? []) as Json[]
  return {
    title: label,
    subtitle: `N° ${m.number} du registre des mandats`,
    agency: head(agency),
    draft: a.modelsReviewed ? undefined : DRAFT,
    footer: `${agency.name} · Mandat n° ${m.number} · fait en deux exemplaires originaux`,
    blocks: [
      { t: 'section', text: 'Le vendeur (mandant)' },
      { t: 'list', items: sellers.map(party) },
      { t: 'section', text: 'L’agence (mandataire)' },
      { t: 'p', text: `${agency.name}, ${or(a.address)}, SIREN ${or(a.siren)}, titulaire de la carte professionnelle n° ${or(a.cardNumber)} délivrée par ${or(a.cardIssuer)}, garantie financière : ${or(a.guarantee)}, assurance de responsabilité civile professionnelle : ${or(a.insurance)}, représentée par ${member.name}.` },
      { t: 'section', text: 'Objet et bien à vendre' },
      { t: 'p', text: 'Le vendeur charge l’agence de rechercher un acquéreur pour le bien suivant, aux conditions ci-dessous.' },
      ...designation(deal),
      { t: 'section', text: 'Prix et honoraires' },
      { t: 'rows', rows: [['Prix de vente, honoraires inclus', eur(m.priceCents)], ['Honoraires TTC', `${eur(m.feesCents ?? 0)} (${String(fees.ratePercent).replace('.', ',')} % du prix ${m.feesPayer === 'BUYER' ? 'hors honoraires' : 'de vente'})`], ['À la charge de', m.feesPayer === 'BUYER' ? 'l’acquéreur' : 'le vendeur'], ['Prix net pour le vendeur', eur(fees.netCents)]] },
      { t: 'p', text: 'Les honoraires sont dus une fois la vente conclue et constatée par un acte écrit signé des deux parties.' },
      { t: 'section', text: 'Durée et fin du mandat' },
      { t: 'p', text: `Le mandat est donné pour ${or(m.months)} mois à compter de sa signature${dates.end ? `, soit jusqu’au ${day(dates.end)}` : ''}. Il prend fin à cette date, sans reconduction tacite.` },
      ...(type !== 'SIMPLE'
        ? ([{ t: 'p', strong: true, text: `EXCLUSIVITÉ : pendant la durée du mandat, le vendeur s’interdit de confier la vente à une autre agence${type === 'EXCLUSIVE' ? ' et de vendre directement sans passer par l’agence' : ' ; il peut vendre lui-même à un acquéreur qu’il a trouvé seul'}. Passé un délai de trois mois à compter de la signature, chaque partie peut mettre fin au mandat à tout moment, par lettre recommandée avec avis de réception, avec un préavis de quinze jours.` }] as Block[])
        : ([{ t: 'p', text: 'Mandat simple : le vendeur peut confier la vente à d’autres agences ou vendre lui-même. Il en informe l’agence sans délai.' }] as Block[])),
      { t: 'section', text: 'Ce que fait l’agence' },
      { t: 'list', items: [`Diffusion de l’annonce : ${or(m.media ?? 'site de l’agence, portails d’annonces, vitrine, fichier d’acquéreurs')}.`, 'Organisation des visites et compte rendu régulier au vendeur.', 'Transmission sans délai de chaque offre reçue.', 'L’agence ne reçoit aucun fonds pour le compte du vendeur, sauf mention contraire au compromis.'] },
      ...(m.offPremises ? ([{ t: 'section', text: 'Droit de rétractation' }, { t: 'p', text: 'Mandat signé hors de l’agence : le vendeur peut se rétracter, sans donner de motif, pendant quatorze jours à compter de la signature, par lettre recommandée avec avis de réception ou par toute déclaration écrite sans ambiguïté adressée à l’agence.' }] as Block[]) : []),
      ...(m.special ? ([{ t: 'section', text: 'Conditions particulières' }, { t: 'p', text: String(m.special) }] as Block[]) : []),
      ...(amendments.length ? ([{ t: 'section', text: 'Avenants' }, { t: 'list', items: amendments.map((x) => `Le ${day(x.date)} : nouveau prix de vente ${eur(x.priceCents)}, honoraires inclus.`) }] as Block[]) : []),
      { t: 'p', text: `Fait à ${or(m.place)}, le ${day(m.signedAt)}, en deux exemplaires originaux, un pour chaque partie.` },
      { t: 'signatures', boxes: [...sellers.map((c) => ({ label: 'Le vendeur', name: c.name, hint: '« Lu et approuvé, bon pour mandat »' })), { label: 'L’agence', name: member.name, hint: '« Mandat accepté »' }] },
    ],
  }
}

async function sheet({ agency, deal }: DocContext, poster = false): Promise<AgencyDoc> {
  const d = dealData(deal)
  const f = propertyFacts(d)
  const p = d.poster ?? {}
  const ids = poster && p.photo ? [p.photo as string] : ((d.ad?.photos?.length ? d.ad.photos : d.photos ?? []) as string[]).slice(0, poster ? 1 : 7)
  const photos = await photosAsDataUrls(agency.id, ids, 1200)
  const legal = adLegal(d, asData(agency.data))
  return {
    title: String((poster ? p.hook : null) || d.ad?.hook || `${f.kindLabel} à vendre`),
    subtitle: [f.city, f.surface ? `${f.surface} m²` : '', f.rooms ? `${f.rooms} pièces` : '', `réf. ${deal.ref}`].filter(Boolean).join(' · '),
    agency: head(agency),
    blocks: [
      { t: 'photos', images: photos.slice(0, 1), big: true },
      { t: 'price', label: 'Prix de vente', value: eur(dealPrice(d)), sub: d.mandate?.feesPayer === 'BUYER' ? 'Honoraires inclus, à la charge de l’acquéreur' : 'Honoraires à la charge du vendeur' },
      { t: 'p', text: String((poster ? p.description : null) || d.ad?.description || '') },
      ...(poster ? [] : ([{ t: 'photos', images: photos.slice(1) }, { t: 'section', text: 'Caractéristiques' }, ...designation(deal)] as Block[])),
      ...legal.lines.map((text) => ({ t: 'p', small: true, text }) as Block),
    ],
  }
}

async function internal({ agency, member, deal }: DocContext): Promise<AgencyDoc> {
  const d = dealData(deal)
  const m = d.mandate ?? {}
  const sellers = await clients(agency.id, deal.sellerIds)
  const fees = mandateFees(dealPrice(d) ?? 0, m.feesCents ?? 0, m.feesPayer)
  const sp = d.sellerProfile ?? {}
  return {
    title: 'Fiche négociateur',
    subtitle: `Réf. ${deal.ref} · document interne, à ne pas remettre`,
    agency: head(agency),
    blocks: [
      { t: 'rows', rows: [['Statut', DEAL_STATUS[deal.status as DealStatus]], ['Conseiller', member.name], ['Prix affiché', eur(dealPrice(d))], ['Marge de négociation', m.negotiableCents ? eur(m.negotiableCents) : null], ['Net vendeur', eur(fees.netCents)], ['Honoraires TTC', eur(m.feesCents ?? 0)], ['Mandat', m.number ? `n° ${m.number}, ${m.signedAt ? `signé le ${day(m.signedAt)}` : 'pas encore signé'}` : 'aucun']] },
      { t: 'section', text: 'Vendeur' },
      { t: 'table', columns: ['Nom', 'Téléphone', 'Email'], widths: [36, 24, 40], rows: sellers.map((c) => [c.name, c.phone ?? '', c.email ?? '']) },
      { t: 'rows', rows: [['Pourquoi il vend', sp.whySell], ['Date souhaitée', sp.plannedDate], ['Points forts', sp.strengths], ['Points faibles', sp.weaknesses]] },
      { t: 'section', text: 'Bien' },
      ...designation(deal),
      { t: 'section', text: 'Consignes de visite' },
      { t: 'p', text: String(mainLot(d).instructions || 'Aucune consigne.') },
    ],
  }
}

async function compromis({ agency, member, deal }: DocContext): Promise<AgencyDoc> {
  const d = dealData(deal)
  const c = d.compromise
  if (!c?.createdAt) throw new HttpError(400, 'Générez d’abord le compromis.')
  const a = asData(agency.data)
  const [sellers, buyers] = await Promise.all([clients(agency.id, deal.sellerIds), clients(agency.id, deal.buyerIds)])
  const fees = mandateFees(c.priceCents, c.feesCents ?? 0, d.mandate?.feesPayer)
  const notary = (n: Json | undefined) => (n?.name ? [n.name, n.office, n.address, n.phone, n.email].filter(Boolean).join(', ') : BLANK)
  const loan = c.financing ?? {}
  return {
    title: 'Compromis de vente',
    subtitle: `Réf. ${deal.ref} · mandat n° ${or(d.mandate?.number)}`,
    agency: head(agency),
    draft: a.modelsReviewed ? undefined : DRAFT,
    blocks: [
      { t: 'section', text: '1. Les parties' },
      { t: 'p', strong: true, text: 'Le vendeur' },
      { t: 'list', items: sellers.map(party) },
      { t: 'p', strong: true, text: 'L’acquéreur' },
      { t: 'list', items: buyers.map(party) },
      { t: 'p', text: 'Le vendeur vend à l’acquéreur, qui accepte, le bien décrit ci-dessous, sous les conditions suspensives du présent acte.' },
      { t: 'section', text: '2. Le bien vendu' },
      ...designation(deal),
      { t: 'rows', rows: [['Origine de propriété', or(c.origin)], ['Servitudes', or(c.easements)], ['Hypothèques', or(c.mortgages)], ['Mobilier inclus', c.furniture]] },
      { t: 'section', text: '3. Prix et paiement' },
      { t: 'rows', rows: [['Prix de vente', eur(c.priceCents)], ['Dont honoraires de l’agence TTC', eur(c.feesCents ?? 0)], ['À la charge de', d.mandate?.feesPayer === 'BUYER' ? 'l’acquéreur' : 'le vendeur'], ['Net pour le vendeur', eur(fees.netCents)], ['Apport de l’acquéreur', loan.contributionCents ? eur(loan.contributionCents) : null], ['Prêt demandé', loan.loanCents ? `${eur(loan.loanCents)} sur ${or(loan.years)} ans, taux maximum ${or(loan.maxRate)} %` : 'Aucun prêt : l’acquéreur déclare ne pas en demander']] },
      { t: 'section', text: '4. Dépôt de garantie (séquestre)' },
      { t: 'p', text: c.escrow?.amountCents ? `L’acquéreur verse ${eur(c.escrow.amountCents)} entre les mains de ${or(c.escrow.holder)}, au plus tard le ${day(c.escrow.dueAt)}. Cette somme s’impute sur le prix. Elle lui est rendue si une condition suspensive n’est pas réalisée ou s’il se rétracte dans le délai légal.` : 'Aucun dépôt de garantie n’est prévu.' },
      { t: 'section', text: '5. Conditions suspensives' },
      { t: 'list', items: ((c.conditions ?? []) as Json[]).length ? (c.conditions as Json[]).map((x) => `${x.label}${x.dueAt ? `, au plus tard le ${day(x.dueAt)}` : ''}`) : ['Aucune condition suspensive.'] },
      { t: 'section', text: '6. Rétractation' },
      { t: 'p', text: 'L’acquéreur non professionnel d’un logement peut se rétracter pendant dix jours à compter du lendemain de la première présentation de la lettre recommandée lui notifiant cet acte, sans donner de motif, par lettre recommandée avec avis de réception.' },
      { t: 'section', text: '7. Acte définitif et notaires' },
      { t: 'rows', rows: [['Acte authentique au plus tard le', day(d.deed?.expectedAt)], ['Notaire du vendeur', notary(c.sellerNotary)], ['Notaire de l’acquéreur', notary(c.buyerNotary)], ['Entrée en jouissance', or(c.possession ?? 'le jour de l’acte authentique')]] },
      ...(c.special ? ([{ t: 'section', text: '8. Conditions particulières' }, { t: 'p', text: String(c.special) }] as Block[]) : []),
      { t: 'section', text: 'Documents remis à l’acquéreur' },
      { t: 'list', items: ((d.diagnostics ?? []) as Json[]).filter((x) => x.doneAt).map((x) => `${x.label} du ${day(x.doneAt)}`).concat(mainLot(d).features?.copro === 'Oui' ? ['Règlement de copropriété, procès-verbaux des assemblées, fiche synthétique et état daté'] : []).concat((d.diagnostics ?? []).some((x) => x.doneAt) ? [] : ['Dossier de diagnostics : à joindre']) },
      { t: 'p', text: `Fait à ${or(c.place)}, le ${day(c.signedAt)}.` },
      { t: 'signatures', boxes: [...sellers.map((x) => ({ label: 'Le vendeur', name: x.name })), ...buyers.map((x) => ({ label: 'L’acquéreur', name: x.name })), { label: 'L’agence', name: member.name }] },
    ],
  }
}

async function liaison({ agency, member, deal }: DocContext): Promise<AgencyDoc> {
  const d = dealData(deal)
  const c = d.compromise ?? {}
  const [sellers, buyers] = await Promise.all([clients(agency.id, deal.sellerIds), clients(agency.id, deal.buyerIds)])
  return {
    title: 'Fiche de liaison notaire',
    subtitle: `Réf. ${deal.ref} · suivie par ${member.name}, ${member.phone ?? member.email}`,
    agency: head(agency),
    blocks: [
      { t: 'section', text: 'Vendeur' },
      { t: 'list', items: sellers.map((x) => `${party(x)}. Tél. ${or(x.phone)}, ${or(x.email)}`) },
      { t: 'section', text: 'Acquéreur' },
      { t: 'list', items: buyers.length ? buyers.map((x) => `${party(x)}. Tél. ${or(x.phone)}, ${or(x.email)}`) : [BLANK] },
      { t: 'section', text: 'Bien' },
      ...designation(deal),
      { t: 'section', text: 'Vente' },
      { t: 'rows', rows: [['Prix', eur(c.priceCents ?? dealPrice(d))], ['Honoraires TTC', eur(c.feesCents ?? d.mandate?.feesCents ?? 0)], ['Charge des honoraires', d.mandate?.feesPayer === 'BUYER' ? 'Acquéreur' : 'Vendeur'], ['Compromis signé le', day(c.signedAt)], ['Fin de rétractation', day(c.coolingOffEnd)], ['Séquestre', c.escrow?.amountCents ? `${eur(c.escrow.amountCents)}, ${or(c.escrow.holder)}` : null], ['Acte prévu le', day(d.deed?.expectedAt)], ['Notaire du vendeur', [c.sellerNotary?.name, c.sellerNotary?.email, c.sellerNotary?.phone].filter(Boolean).join(', ')], ['Notaire de l’acquéreur', [c.buyerNotary?.name, c.buyerNotary?.email, c.buyerNotary?.phone].filter(Boolean).join(', ')]] },
      { t: 'section', text: 'Conditions suspensives' },
      { t: 'table', columns: ['Condition', 'Échéance', 'Levée le'], widths: [56, 22, 22], rows: ((c.conditions ?? []) as Json[]).map((x) => [String(x.label), day(x.dueAt), x.liftedAt ? day(x.liftedAt) : 'En attente']) },
    ],
  }
}

async function honoraires({ agency, member, deal }: DocContext): Promise<AgencyDoc> {
  const d = dealData(deal)
  const c = d.compromise ?? {}
  const price = c.priceCents ?? dealPrice(d)
  const ttc = c.feesCents ?? d.mandate?.feesCents
  if (!price || !ttc) throw new HttpError(400, 'Indiquez d’abord le prix et les honoraires dans le mandat.')
  const f = mandateFees(price, ttc, d.mandate?.feesPayer)
  const members = await prisma.agencyMember.findMany({ where: { agencyId: agency.id } })
  const split = d.split ?? []
  const parts = splitAmounts(split, f.feesHtCents)
  const payer = await clients(agency.id, d.mandate?.feesPayer === 'BUYER' ? deal.buyerIds : deal.sellerIds)
  return {
    title: 'Note d’honoraires',
    subtitle: `Réf. ${deal.ref} · préparée le ${day(today())} par ${member.name}`,
    agency: head(agency),
    blocks: [
      { t: 'rows', rows: [['À la charge de', payer.map((x) => x.name).join(', ') || BLANK], ['Bien', propertyFacts(d).address], ['Mandat', `n° ${or(d.mandate?.number)}`], ['Acte authentique', day(d.deed?.signedAt ?? d.deed?.expectedAt)]] },
      { t: 'table', columns: ['Objet', 'Hors taxes', 'TVA 20 %', 'TTC'], widths: [46, 18, 18, 18], rows: [['Honoraires de transaction', eur(f.feesHtCents), eur(f.vatCents), eur(ttc)]] },
      { t: 'section', text: 'Répartition interne (à retirer avant envoi au client)' },
      { t: 'table', columns: ['Conseiller', 'Rôle', 'Part', 'Hors taxes'], widths: [40, 24, 14, 22], rows: split.map((l, i) => [members.find((x) => x.id === l.memberId)?.name ?? '', l.side === 'ENTRY' ? 'A rentré le mandat' : 'A trouvé l’acquéreur', `${String(l.percent).replace('.', ',')} %`, eur(parts[i])]) },
      { t: 'p', small: true, text: 'Ce document prépare votre facture. Il ne la remplace pas : la facture officielle, avec son numéro, s’établit dans votre logiciel de facturation.' },
    ],
  }
}

export async function kycDoc(ctx: DocContext, clientId: string): Promise<AgencyDoc> {
  const d = dealData(ctx.deal)
  const k = d.kyc?.[clientId]
  const [c] = await clients(ctx.agency.id, [clientId])
  if (!k || !c) throw new HttpError(404, 'Questionnaire introuvable.')
  const v = vigilance(k)
  const yes = (x: unknown) => (x === 'YES' ? 'Oui' : x === 'NO' ? 'Non' : BLANK)
  const [sig] = [k.signature as string | undefined]
  return {
    title: 'Questionnaire de conformité',
    subtitle: `${c.name} · dossier ${ctx.deal.ref}`,
    agency: head(ctx.agency),
    blocks: [
      { t: 'section', text: 'Le client' },
      { t: 'p', text: party(c) },
      { t: 'rows', rows: [['Résidence fiscale', or(k.taxCountry)], ['Secteur d’activité', or(k.sector)], ['Activité hors de France', yes(k.abroadActivity)], ['Personne politiquement exposée', yes(k.pep)]] },
      { t: 'section', text: 'L’opération' },
      { t: 'rows', rows: [['Conditions inhabituelles', yes(k.unusual)], ['Origine du bien ou des fonds', or(k.acquired)], ['Titre ou justificatif fourni', yes(k.titleProvided)], ['Lien avec un collaborateur', yes(k.staffLink)]] },
      { t: 'section', text: 'Les fonds' },
      { t: 'rows', rows: [['Destination ou emploi', or(k.fundsPurpose)], ['Destinataire', or(k.fundsRecipient)], ['Pays', or(k.fundsCountry)]] },
      { t: 'p', text: `Je déclare sur l’honneur que ces informations sont exactes. Fait à ${or(k.madeAt)}, le ${day(k.signedAt)}.` },
      { t: 'signatures', boxes: [{ label: 'Le client', name: c.name, image: sig }] },
      ...(k.validatedAt ? ([{ t: 'section', text: 'Partie réservée à l’agence' }, { t: 'rows', rows: [['Classement', v.label], ['Raisons', v.reasons.join(' ; ') || 'Aucune'], ['Validé le', day(k.validatedAt)], ['Validé par', k.validatedBy]] }, { t: 'list', items: v.documents }] as Block[]) : []),
    ],
  }
}

export async function visitDoc(ctx: DocContext, a: AgencyAppointment): Promise<AgencyDoc> {
  const x = asData(a.data)
  const [c] = a.clientId ? await clients(ctx.agency.id, [a.clientId]) : []
  const d = dealData(ctx.deal)
  return {
    title: 'Bon de visite',
    subtitle: `Mandat n° ${or(d.mandate?.number)} · réf. ${ctx.deal.ref}`,
    agency: head(ctx.agency),
    blocks: [
      { t: 'rows', rows: [['Visiteur', c?.name ?? BLANK], ['Téléphone', c?.phone], ['Email', c?.email], ['Bien visité', propertyFacts(d).address], ['Prix affiché', eur(dealPrice(d))], ['Date et heure', a.startsAt.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' })], ['Conseiller', ctx.member.name]] },
      { t: 'p', text: `Le visiteur reconnaît avoir visité ce bien avec ${ctx.agency.name}, et s’engage à ne pas traiter directement avec le vendeur sans l’agence.` },
      { t: 'signatures', boxes: [{ label: 'Le visiteur', name: c?.name, image: x.signature, hint: x.signedAt ? `Signé le ${day(x.signedAt)}` : undefined }, { label: 'Le conseiller', name: ctx.member.name }] },
    ],
  }
}

export async function offerDoc(ctx: DocContext, o: AgencyOffer): Promise<AgencyDoc> {
  const x = asData(o.data)
  const [c] = await clients(ctx.agency.id, [o.clientId])
  const d = dealData(ctx.deal)
  return {
    title: 'Offre d’achat',
    subtitle: `Réf. ${ctx.deal.ref} · ${propertyFacts(d).address}`,
    agency: head(ctx.agency),
    blocks: [
      { t: 'p', text: c ? party(c) : BLANK },
      { t: 'price', label: 'Prix proposé', value: eur(o.amountCents), sub: `Prix affiché : ${eur(dealPrice(d))}` },
      { t: 'rows', rows: [['Offre faite le', day(o.createdAt.toISOString())], ['Valable jusqu’au', day(x.validUntil)], ['Apport', x.contributionCents ? eur(x.contributionCents) : null], ['Prêt envisagé', x.loanCents ? eur(x.loanCents) : 'Aucun'], ['Conditions', x.conditions]] },
      { t: 'p', text: 'L’offre acceptée par le vendeur est suivie d’un compromis de vente. Aucune somme n’est versée avec cette offre.' },
      { t: 'signatures', boxes: [{ label: 'L’acquéreur', name: c?.name }, { label: 'Le vendeur, bon pour accord', name: '' }] },
    ],
  }
}

export async function gainDoc(ctx: DocContext, i: Parameters<typeof capitalGain>[0]): Promise<AgencyDoc> {
  const g = capitalGain(i)
  return {
    title: 'Plus-value : première estimation',
    subtitle: propertyFacts(dealData(ctx.deal)).address,
    agency: head(ctx.agency),
    blocks: [
      { t: 'rows', rows: [['Prix de vente', eur(i.saleCents)], ['Prix d’achat', eur(i.purchaseCents)], ['Frais d’achat retenus', eur(g.feesCents)], ['Travaux retenus', eur(g.worksCents)], ['Années de détention', i.years], ['Plus-value avant abattement', eur(g.grossCents)], ['Abattement, impôt', `${g.allowance.tax} %`], ['Abattement, prélèvements sociaux', `${String(g.allowance.social).replace('.', ',')} %`]] },
      { t: 'price', label: 'Impôt et prélèvements estimés', value: eur(g.totalCents), sub: g.exempt ?? `Impôt : ${eur(g.taxCents)} ; prélèvements sociaux : ${eur(g.socialCents)}` },
      ...(g.surtax ? ([{ t: 'p', text: 'Plus-value imposable de plus de 50 000 € : une taxe supplémentaire de 2 à 6 % s’ajoute. Le notaire la calcule.' }] as Block[]) : []),
      { t: 'p', small: true, text: 'Règles : service-public.gouv.fr, fiche F10864, vérifiée le 15 avril 2026. Estimation indicative : le notaire fait le calcul définitif.' },
    ],
  }
}

export async function neighbourDoc(ctx: DocContext, text: string): Promise<AgencyDoc> {
  return { title: 'Votre quartier nous intéresse', agency: head(ctx.agency), blocks: [...text.split(/\n{2,}/).map((x) => ({ t: 'p', text: x }) as Block), { t: 'signatures', boxes: [{ label: 'Votre conseiller', name: `${ctx.member.name}${ctx.member.phone ? `, ${ctx.member.phone}` : ''}` }] }] }
}

export async function registerDoc(agency: Agency): Promise<AgencyDoc> {
  const deals = (await prisma.agencyDeal.findMany({ where: { agencyId: agency.id } })).map((d) => ({ d, x: dealData(d) })).filter(({ x }) => x.mandate?.number).sort((a, b) => a.x.mandate!.number - b.x.mandate!.number)
  const names = new Map((await prisma.agencyClient.findMany({ where: { agencyId: agency.id }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  return {
    title: 'Registre des mandats',
    subtitle: `${deals.length} mandat${deals.length > 1 ? 's' : ''} au ${day(today())}`,
    agency: head(agency),
    blocks: [{ t: 'table', columns: ['N°', 'Signé le', 'Vendeur', 'Bien', 'Type'], widths: [8, 15, 26, 35, 16], rows: deals.map(({ d, x }) => [String(x.mandate!.number), x.mandate!.signedAt ? day(x.mandate!.signedAt) : 'Non signé', d.sellerIds.map((id) => names.get(id)).join(', '), propertyFacts(x).address, { SIMPLE: 'Simple', EXCLUSIVE: 'Exclusif', SEMI: 'Semi-exclusif' }[x.mandate!.type as string] ?? 'Simple']) }],
  }
}

export const DEAL_DOCS: Record<string, (c: DocContext) => Promise<AgencyDoc>> = {
  estimation,
  mandat,
  'fiche-commerciale': (c) => sheet(c),
  affiche: (c) => sheet(c, true),
  'fiche-nego': internal,
  compromis,
  'fiche-liaison': liaison,
  honoraires,
}
export { KYC_REQUIRED, renderAgencyPdf }
