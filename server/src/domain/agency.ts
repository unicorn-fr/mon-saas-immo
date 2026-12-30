/**
 * Bailio Agence : règles de la transaction (sans base ni réseau), testées dans agency.test.ts.
 * Montants en centimes, dates « AAAA-MM-JJ ». Règles de droit : sources et dates dans docs/legal/agence-transaction.md.
 */

export const DEAL_STATUS = {
  ESTIMATE: 'Estimation en cours',
  AVAILABLE: 'Disponible',
  OFFER: 'Offre acceptée',
  COMPROMISE: 'Compromis à signer',
  SIGNED: 'Compromis signé',
  SOLD: 'Vendu',
  CLOSED: 'Sans suite',
} as const
export type DealStatus = keyof typeof DEAL_STATUS

export type Json = Record<string, any>

export interface Lot {
  id: string
  main?: boolean
  kind?: string
  address?: Json
  features?: Json
  instructions?: string
  rooms?: Json[]
  outdoors?: Json[]
}

export interface DealData {
  lots?: Lot[]
  sellerProfile?: Json
  photos?: string[]
  estimate?: Json
  mandate?: Json
  ad?: Json
  poster?: Json
  report?: Json
  diagnostics?: Json[]
  services?: Json[]
  compromise?: Json
  deed?: Json
  split?: SplitLine[]
  kyc?: Record<string, Json>
  favorites?: string[]
  offMarket?: boolean
  closed?: Json
}

export const mainLot = (d: DealData): Lot => d.lots?.find((l) => l.main) ?? d.lots?.[0] ?? { id: '' }

export const KIND_LABEL: Record<string, string> = { APARTMENT: 'Appartement', HOUSE: 'Maison', PARKING: 'Stationnement', LAND: 'Terrain', BUILDING: 'Immeuble', COMMERCIAL: 'Local' }

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** Résumé du bien, repris par les listes, les documents et l'annonce. */
export function propertyFacts(d: DealData) {
  const l = mainLot(d)
  const f = l.features ?? {}
  const a = l.address ?? {}
  const beds = (l.rooms ?? []).filter((r) => /chambre/i.test(String(r.type ?? ''))).length
  return {
    kind: l.kind ?? null,
    kindLabel: KIND_LABEL[l.kind ?? ''] ?? 'Bien',
    address: String(a.label ?? ''),
    city: String(a.city ?? ''),
    postalCode: String(a.postalCode ?? ''),
    inseeCode: String(a.inseeCode ?? ''),
    lat: num(a.lat),
    lon: num(a.lon),
    surface: num(f.surface),
    rooms: num(f.rooms),
    bedrooms: num(f.bedrooms) ?? (beds || null),
    outdoors: (l.outdoors ?? []).map((o) => String(o.type ?? '')).filter(Boolean),
    parking: (d.lots ?? []).some((x) => x.kind === 'PARKING'),
    dpe: String(f.dpe ?? ''),
    ges: String(f.ges ?? ''),
  }
}

/** Prix affiché : dernier avenant du mandat, sinon mandat, sinon estimation retenue. */
export function dealPrice(d: DealData): number | null {
  const amendments = (d.mandate?.amendments ?? []) as Json[]
  return num(amendments[amendments.length - 1]?.priceCents) ?? num(d.mandate?.priceCents) ?? num(d.estimate?.priceCents)
}

// ── Honoraires ───────────────────────────────────────────────────────────────

export const VAT_RATE = 20

/**
 * Honoraires d'un mandat. Prix de vente = honoraires inclus. Le taux d'une annonce se calcule sur le prix hors honoraires
 * quand ils sont à la charge de l'acquéreur ; à la charge du vendeur, il est donné sur le prix de vente.
 */
export function mandateFees(priceCents: number, feesCents: number, payer: 'SELLER' | 'BUYER' = 'SELLER') {
  const fees = Math.max(0, Math.min(feesCents, priceCents))
  const net = priceCents - fees
  const base = payer === 'BUYER' ? net : priceCents
  const ht = Math.round((fees * 100) / (100 + VAT_RATE))
  return { netCents: net, feesHtCents: ht, vatCents: fees - ht, ratePercent: base > 0 ? Math.round((fees / base) * 10_000) / 100 : 0 }
}

/** Barème de l'agence : tranche qui contient le prix (jusqu'à `upTo` compris), montant fixe ou pourcentage. */
export function scaleFees(scale: Array<{ upToCents?: number | null; percent?: number | null; fixedCents?: number | null }> | undefined, priceCents: number): number | null {
  const rows = [...(scale ?? [])].sort((a, b) => (a.upToCents ?? Infinity) - (b.upToCents ?? Infinity))
  const row = rows.find((r) => !r.upToCents || priceCents <= r.upToCents)
  if (!row) return null
  if (row.fixedCents) return row.fixedCents
  return row.percent ? Math.round((priceCents * row.percent) / 100) : null
}

// ── Clés de répartition ──────────────────────────────────────────────────────

export interface SplitLine {
  memberId: string
  /** ENTRY : a rentré le mandat. EXIT : a trouvé l'acquéreur. */
  side: 'ENTRY' | 'EXIT'
  percent: number
}

export const defaultSplit = (memberId: string): SplitLine[] => [
  { memberId, side: 'ENTRY', percent: 50 },
  { memberId, side: 'EXIT', percent: 50 },
]

export function splitError(lines: SplitLine[]): string | null {
  if (!lines.length) return 'Indiquez au moins un conseiller.'
  if (lines.some((l) => !(l.percent > 0) || l.percent > 100)) return 'Chaque part doit être comprise entre 0 et 100 %.'
  const total = Math.round(lines.reduce((s, l) => s + l.percent, 0) * 100) / 100
  return total === 100 ? null : `Le total des parts doit faire 100 % (il fait ${String(total).replace('.', ',')} %).`
}

/** Part de chacun, au centime : la dernière ligne reçoit l'arrondi, la somme vaut toujours le total. */
export function splitAmounts(lines: SplitLine[], totalCents: number): number[] {
  let left = totalCents
  return lines.map((l, i) => {
    const v = i === lines.length - 1 ? left : Math.round((totalCents * l.percent) / 100)
    left -= v
    return v
  })
}

// ── Statut et avancement ─────────────────────────────────────────────────────

export function dealStatus(d: DealData, hasAcceptedOffer: boolean): DealStatus {
  if (d.closed?.at) return 'CLOSED'
  if (d.deed?.signedAt) return 'SOLD'
  if (d.compromise?.signedAt) return 'SIGNED'
  if (d.compromise?.createdAt) return 'COMPROMISE'
  if (hasAcceptedOffer) return 'OFFER'
  if (d.mandate?.signedAt) return 'AVAILABLE'
  return 'ESTIMATE'
}

export const mandateSigned = (d: DealData) => Boolean(d.mandate?.signedAt)

const addMonths = (iso: string, months: number) => {
  const [y, m, day] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(day, last))).toISOString().slice(0, 10)
}
export const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/** Fin du mandat et fin de l'exclusivité irrévocable (trois mois après la signature, puis dénonçable avec 15 jours de préavis). */
export function mandateDates(m: Json | undefined) {
  if (!m?.signedAt) return { end: null, exclusivityEnd: null }
  const signed = String(m.signedAt).slice(0, 10)
  return { end: m.months ? addMonths(signed, Number(m.months)) : null, exclusivityEnd: m.type === 'EXCLUSIVE' || m.type === 'SEMI' ? addMonths(signed, 3) : null }
}

/** Dernier jour pour se rétracter : dix jours à partir du lendemain de la première présentation, reporté au jour ouvrable suivant. */
export function coolingOffEnd(notified: string, holidays: string[] = []): string {
  let d = addDays(notified, 10)
  const off = (x: string) => {
    const w = new Date(`${x}T00:00:00Z`).getUTCDay()
    return w === 0 || w === 6 || holidays.includes(x) || frenchHolidays(Number(x.slice(0, 4))).includes(x)
  }
  while (off(d)) d = addDays(d, 1)
  return d
}

export function frenchHolidays(year: number): string[] {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  const easter = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return [`${year}-01-01`, addDays(easter, 1), `${year}-05-01`, `${year}-05-08`, addDays(easter, 39), addDays(easter, 50), `${year}-07-14`, `${year}-08-15`, `${year}-11-01`, `${year}-11-11`, `${year}-12-25`]
}

/** Prochaine chose à faire dans le dossier, avec la page où la faire. */
export function nextStep(d: DealData, s: { sellers: number; visits: number; pendingOffers: number; accepted: boolean; status: DealStatus }): { label: string; page: string } | null {
  if (s.status === 'CLOSED') return null
  if (s.status === 'SOLD') return d.deed?.feesPaidAt ? null : { label: 'Noter les honoraires encaissés', page: 'acte' }
  const f = propertyFacts(d)
  if (!s.sellers) return { label: 'Ajouter le vendeur', page: 'vendeur' }
  if (!f.address || !f.kind) return { label: 'Indiquer l’adresse du bien', page: 'bien' }
  if (!f.surface && f.kind !== 'PARKING') return { label: 'Compléter les caractéristiques du bien', page: 'bien' }
  if (!d.estimate?.priceCents) return { label: 'Estimer le bien', page: 'estimation' }
  if (!d.mandate?.number) return { label: 'Préparer le mandat', page: 'mandat' }
  if (!d.mandate?.signedAt) return { label: 'Faire signer le mandat', page: 'mandat' }
  if (s.status === 'SIGNED') {
    const open = ((d.compromise?.conditions ?? []) as Json[]).filter((c) => !c.liftedAt)
    if (!d.compromise?.notifiedAt) return { label: 'Notifier le compromis à l’acquéreur', page: 'compromis' }
    if (open.length) return { label: `Suivre ${open.length > 1 ? `les ${open.length} conditions suspensives` : 'la condition suspensive'}`, page: 'conditions' }
    return { label: 'Préparer l’acte authentique', page: 'acte' }
  }
  if (s.status === 'COMPROMISE') return { label: 'Faire signer le compromis', page: 'compromis' }
  if (s.accepted) return { label: 'Préparer le compromis', page: 'compromis' }
  if (!(d.photos ?? []).length) return { label: 'Ajouter des photos', page: 'photos' }
  if (!d.ad?.hook || !d.ad?.description) return { label: 'Rédiger l’annonce', page: 'annonce' }
  if (s.pendingOffers) return { label: 'Répondre à l’offre reçue', page: 'offres' }
  if (!s.visits) return { label: 'Proposer le bien aux acquéreurs', page: 'acquereurs' }
  if (!d.report?.firstSentAt) return { label: 'Envoyer un compte rendu au vendeur', page: 'compte-rendu' }
  return { label: 'Planifier une visite', page: 'visites' }
}

// ── Rapprochement acquéreurs / biens ─────────────────────────────────────────

export interface SearchProfile {
  id: string
  label?: string
  active?: boolean
  kinds?: string[]
  budgetMinCents?: number | null
  budgetMaxCents?: number | null
  surfaceMin?: number | null
  surfaceMax?: number | null
  roomsMin?: number | null
  bedroomsMin?: number | null
  /** Villes ou codes postaux, séparés par des virgules. Vide : partout. */
  places?: string
  outdoor?: boolean
  parking?: boolean
}

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Le bien répond-il à la recherche ? Tolérance de 5 % sur le budget ; une information absente du bien n'écarte pas. */
export function matches(p: SearchProfile, d: DealData): boolean {
  if (p.active === false) return false
  const f = propertyFacts(d)
  const price = dealPrice(d)
  if (p.kinds?.length && (!f.kind || !p.kinds.includes(f.kind))) return false
  if (price) {
    if (p.budgetMaxCents && price > p.budgetMaxCents * 1.05) return false
    if (p.budgetMinCents && price < p.budgetMinCents) return false
  }
  if (f.surface) {
    if (p.surfaceMin && f.surface < p.surfaceMin) return false
    if (p.surfaceMax && f.surface > p.surfaceMax) return false
  }
  if (p.roomsMin && f.rooms !== null && f.rooms < p.roomsMin) return false
  if (p.bedroomsMin && f.bedrooms !== null && f.bedrooms < p.bedroomsMin) return false
  if (p.outdoor && !f.outdoors.length) return false
  if (p.parking && !f.parking) return false
  const places = String(p.places ?? '').split(',').map(plain).filter(Boolean)
  if (places.length && !places.some((x) => (/^\d{2,5}$/.test(x) ? f.postalCode.startsWith(x) : plain(f.city).includes(x)))) return false
  return true
}

// ── Vigilance (lutte contre le blanchiment) ──────────────────────────────────

/** Aide au classement, jamais une décision : chaque raison est donnée, l'agence tranche et garde les justificatifs. */
export function vigilance(k: Json): { level: 'SIMPLE' | 'STANDARD' | 'REINFORCED'; label: string; reasons: string[]; documents: string[] } {
  const reasons: string[] = []
  if (k.pep === 'YES') reasons.push('Personne politiquement exposée ou proche')
  if (k.unusual === 'YES') reasons.push('Conditions de l’opération inhabituelles')
  if (k.abroadActivity === 'YES') reasons.push('Activité hors de France')
  if (k.taxCountry && plain(String(k.taxCountry)) !== 'france') reasons.push('Résidence fiscale hors de France')
  if (k.fundsCountry && plain(String(k.fundsCountry)) !== 'france') reasons.push('Fonds venant de l’étranger ou partant à l’étranger')
  if (k.staffLink === 'YES') reasons.push('Lien avec un collaborateur de l’agence')
  const strong = k.pep === 'YES' || k.unusual === 'YES' || reasons.length >= 3
  const level = strong ? 'REINFORCED' : reasons.length ? 'STANDARD' : 'SIMPLE'
  const documents = ['Pièce d’identité en cours de validité', k.role === 'BUYER' ? 'Plan de financement et justificatif de l’apport' : 'Titre de propriété']
  if (reasons.length) documents.push('Justificatif de domicile de moins de trois mois')
  if (strong) documents.push('Justificatif de l’origine des fonds', 'Accord écrit du responsable de l’agence')
  return { level, label: { SIMPLE: 'Vigilance normale', STANDARD: 'Points à vérifier', REINFORCED: 'Vigilance renforcée' }[level], reasons, documents }
}

export const KYC_REQUIRED: Array<[string, string]> = [
  ['taxCountry', 'le pays de résidence fiscale'],
  ['sector', 'le secteur d’activité'],
  ['abroadActivity', 'l’activité hors de France'],
  ['pep', 'l’exposition politique'],
  ['unusual', 'les conditions de l’opération'],
  ['acquired', 'l’origine du bien ou des fonds'],
  ['staffLink', 'le lien avec un collaborateur'],
  ['fundsPurpose', 'la destination des fonds'],
  ['fundsCountry', 'le pays des fonds'],
  ['madeAt', 'le lieu de la déclaration'],
]

// ── Estimation à partir des ventes réelles (DVF, base de l'État) ─────────────

export interface Sale {
  id: string
  date: string
  priceCents: number
  kind: 'APARTMENT' | 'HOUSE'
  surface: number
  rooms: number | null
  address: string
  lat: number | null
  lon: number | null
}

function csvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') quoted = false
      else cur += c
    } else if (c === '"') quoted = true
    else if (c === ',') { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out
}

/** Ventes d'un seul logement (une vente de plusieurs logements n'a pas de prix par logement). */
export function parseDvf(csv: string): Sale[] {
  const lines = csv.split(/\r?\n/)
  const head = csvLine(lines[0] ?? '')
  const col = (n: string) => head.indexOf(n)
  const c = { id: col('id_mutation'), date: col('date_mutation'), nature: col('nature_mutation'), value: col('valeur_fonciere'), no: col('adresse_numero'), street: col('adresse_nom_voie'), type: col('type_local'), surface: col('surface_reelle_bati'), rooms: col('nombre_pieces_principales'), lat: col('latitude'), lon: col('longitude') }
  if (c.id < 0 || c.value < 0 || c.type < 0) return []
  const groups = new Map<string, string[][]>()
  for (const line of lines.slice(1)) {
    if (!line) continue
    const r = csvLine(line)
    if (r[c.nature] !== 'Vente') continue
    const g = groups.get(r[c.id])
    if (g) g.push(r)
    else groups.set(r[c.id], [r])
  }
  const sales: Sale[] = []
  for (const [id, rows] of groups) {
    // Une même maison peut apparaître plusieurs fois (une ligne par terrain) : une seule fois par adresse et surface.
    const homes = new Map(rows.filter((r) => r[c.type] === 'Appartement' || r[c.type] === 'Maison').map((r) => [`${r[c.type]}|${r[c.surface]}|${r[c.no]}|${r[c.street]}`, r]))
    if (homes.size !== 1 || rows.some((r) => /local/i.test(r[c.type]))) continue
    const r = [...homes.values()][0]
    const price = Number(r[c.value])
    const surface = Number(r[c.surface])
    if (!(price > 1000) || !(surface >= 8)) continue
    sales.push({ id, date: r[c.date], priceCents: Math.round(price * 100), kind: r[c.type] === 'Maison' ? 'HOUSE' : 'APARTMENT', surface, rooms: Number(r[c.rooms]) || null, address: [r[c.no], r[c.street]].filter(Boolean).join(' '), lat: Number(r[c.lat]) || null, lon: Number(r[c.lon]) || null })
  }
  return sales
}

export function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.round(Math.sqrt(x * x + y * y) * 6_371_000)
}

const quantile = (v: number[], q: number) => {
  const i = (v.length - 1) * q
  const lo = Math.floor(i)
  return v[lo] + (v[Math.min(lo + 1, v.length - 1)] - v[lo]) * (i - lo)
}
const round100 = (cents: number) => Math.round(cents / 10_000) * 10_000

/**
 * Fourchette d'après les ventes comparables : même type, surface proche, au plus près d'abord. Le cercle s'élargit tant
 * qu'il y a moins de huit ventes. Bas et haut : premier et troisième quart des prix au m². Null sous cinq ventes.
 */
export function estimateFromSales(sales: Sale[], target: { kind: string; surface: number; lat: number | null; lon: number | null }) {
  const same = sales.filter((s) => s.kind === target.kind)
  const point = target.lat !== null && target.lon !== null ? { lat: target.lat, lon: target.lon } : null
  const withDistance = same.map((s) => ({ ...s, distance: point && s.lat && s.lon ? distanceM(point, { lat: s.lat, lon: s.lon }) : null }))
  const steps: Array<[number, number]> = [[500, 0.25], [1000, 0.3], [2000, 0.35], [5000, 0.4], [Infinity, 0.5]]
  let picked: typeof withDistance = []
  let radius = Infinity
  for (const [r, tol] of steps) {
    picked = withDistance.filter((s) => Math.abs(s.surface - target.surface) <= target.surface * tol && (r === Infinity || (s.distance !== null && s.distance <= r)))
    radius = r
    if (picked.length >= 8) break
  }
  if (picked.length < 5) return null
  const ppm = picked.map((s) => s.priceCents / s.surface).sort((a, b) => a - b)
  return {
    count: picked.length,
    radius: radius === Infinity ? null : radius,
    minCents: round100(quantile(ppm, 0.25) * target.surface),
    midCents: round100(quantile(ppm, 0.5) * target.surface),
    maxCents: round100(quantile(ppm, 0.75) * target.surface),
    comparables: picked.sort((a, b) => (a.distance ?? 1e9) - (b.distance ?? 1e9) || b.date.localeCompare(a.date)).slice(0, 12),
  }
}

// ── Annonce ──────────────────────────────────────────────────────────────────

const euros = (c: number) => `${Math.round(c / 100).toLocaleString('fr-FR').replace(/\s/g, ' ')} €`
const int = (n: number) => String(n).replace('.', ',')

/** Première version de l'annonce, seulement avec ce que contient la fiche. */
export function draftAd(d: DealData): { hook: string; description: string } {
  const f = propertyFacts(d)
  const l = mainLot(d)
  const x = l.features ?? {}
  const out = f.outdoors.map((o) => o.toLowerCase())
  const size = [f.rooms ? `${f.rooms} pièce${f.rooms > 1 ? 's' : ''}` : '', f.surface ? `${int(f.surface)} m²` : ''].filter(Boolean).join(', ')
  const hook = [`${f.kindLabel}${size ? ` ${size}` : ''}`, out.length ? `avec ${out.slice(0, 2).join(' et ')}` : '', f.city ? `à ${f.city}` : ''].filter(Boolean).join(' ')
  const p: string[] = [`${hook}.`]
  const rooms = (l.rooms ?? []).map((r) => `${String(r.type ?? 'pièce').toLowerCase()}${r.surface ? ` (${int(num(r.surface) ?? 0)} m²)` : ''}`)
  if (rooms.length) p.push(`Il se compose de : ${rooms.join(', ')}.`)
  if (out.length) p.push(`À l’extérieur : ${(l.outdoors ?? []).map((o) => `${String(o.type).toLowerCase()}${o.surface ? ` de ${int(num(o.surface) ?? 0)} m²` : ''}`).join(', ')}.`)
  const more = [x.view ? `vue : ${String(x.view).toLowerCase()}` : '', x.floor ? `étage : ${x.floor}` : '', x.heating ? `chauffage : ${String(x.heating).toLowerCase()}` : '', x.aircon === 'Oui' ? 'climatisation' : '', x.elevator === 'Oui' ? 'ascenseur' : '', f.parking ? 'stationnement' : '', x.year ? `construction : ${x.year}` : ''].filter(Boolean)
  if (more.length) p.push(`À noter : ${more.join(', ')}.`)
  if (x.availability) p.push(`Disponibilité : ${String(x.availability).toLowerCase()}.`)
  return { hook: hook.slice(0, 250), description: p.join('\n\n') }
}

/** Mentions de l'annonce de vente, et ce qui manque pour qu'elle soit complète. */
export function adLegal(d: DealData, agency: Json): { lines: string[]; missing: string[] } {
  const f = propertyFacts(d)
  const x = mainLot(d).features ?? {}
  const price = dealPrice(d)
  const m = d.mandate ?? {}
  const lines: string[] = []
  const missing: string[] = []
  if (price) {
    const fees = mandateFees(price, num(m.feesCents) ?? 0, m.feesPayer)
    if (m.feesPayer === 'BUYER') lines.push(`Prix : ${euros(price)}, honoraires inclus (${int(fees.ratePercent)} % TTC du prix hors honoraires, à la charge de l’acquéreur). Prix hors honoraires : ${euros(fees.netCents)}.`)
    else lines.push(`Prix : ${euros(price)}. Honoraires à la charge du vendeur.`)
  } else missing.push('le prix')
  if (f.surface) lines.push(`Surface : ${int(f.surface)} m²${x.carrez ? ` (loi Carrez : ${int(num(x.carrez) ?? 0)} m²)` : ''}.`)
  else if (f.kind !== 'PARKING') missing.push('la surface')
  const housing = f.kind === 'APARTMENT' || f.kind === 'HOUSE' || f.kind === 'BUILDING'
  if (housing) {
    if (f.dpe && f.ges) {
      lines.push(`DPE : ${f.dpe}. Émissions de gaz à effet de serre : ${f.ges}.`)
      if (f.dpe === 'F' || f.dpe === 'G') lines.push('Logement à consommation énergétique excessive.')
    } else missing.push('les classes du DPE')
    if (x.energyMin && x.energyMax) lines.push(`Dépenses annuelles d’énergie estimées pour un usage standard : entre ${int(num(x.energyMin) ?? 0)} € et ${int(num(x.energyMax) ?? 0)} € par an${x.energyYear ? ` (prix de l’énergie de ${x.energyYear})` : ''}.`)
    else missing.push('les dépenses d’énergie du DPE')
  }
  if (x.copro === 'Oui') {
    if (x.coproLots && x.coproShare !== undefined && x.coproShare !== '') lines.push(`Bien en copropriété : ${x.coproLots} lots. Charges courantes annuelles : ${int(num(x.coproShare) ?? 0)} €. ${x.coproTrouble === 'Oui' ? 'Procédure en cours sur le syndicat des copropriétaires.' : 'Pas de procédure en cours.'}`)
    else missing.push('le nombre de lots et les charges de copropriété')
  }
  lines.push('Les informations sur les risques auxquels ce bien est exposé sont disponibles sur le site Géorisques : www.georisques.gouv.fr')
  if (agency.scaleUrl) lines.push(`Barème des honoraires : ${agency.scaleUrl}`)
  return { lines, missing }
}

/** Contrôle avant diffusion : ce qui empêche une bonne annonce. */
export function adChecks(d: DealData, agency: Json): Array<{ ok: boolean; label: string }> {
  const photos = ((d.ad?.photos ?? []) as string[]).length
  const desc = String(d.ad?.description ?? '')
  const legal = adLegal(d, agency)
  return [
    { ok: mandateSigned(d), label: 'Mandat signé' },
    { ok: Boolean(d.ad?.hook), label: 'Accroche écrite' },
    { ok: desc.length >= 200, label: 'Description d’au moins 200 caractères' },
    { ok: photos >= 5, label: `Au moins 5 photos (${photos} choisie${photos > 1 ? 's' : ''})` },
    { ok: !legal.missing.length, label: legal.missing.length ? `Mentions obligatoires : il manque ${legal.missing.join(', ')}` : 'Mentions obligatoires complètes' },
  ]
}

// ── Compte rendu au vendeur ──────────────────────────────────────────────────

export const REPORT_DAYS = [14, 28, 60, 90]

/** Compte rendu automatique du jour : l'étape la plus récente atteinte et pas encore partie (une seule à la fois). */
export function reportDue(r: Json | undefined, status: DealStatus, today: string): number | null {
  if (status !== 'AVAILABLE' || !r?.firstSentAt || r.auto === false) return null
  const elapsed = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(r.firstSentAt).slice(0, 10)}T00:00:00Z`)) / 86_400_000)
  const done = Math.max(0, ...((r.sent ?? []) as Json[]).map((s) => Number(s.day) || 0))
  const reached = REPORT_DAYS.filter((x) => x <= elapsed && x > done)
  const day = reached[reached.length - 1]
  // Pas de rattrapage : une étape dépassée depuis plus de cinq jours attend la suivante.
  return day !== undefined && elapsed - day <= 5 ? day : null
}

// ── Prêt ─────────────────────────────────────────────────────────────────────

export function monthlyPayment(capitalCents: number, ratePercent: number, months: number): number {
  if (!(capitalCents > 0) || !(months > 0)) return 0
  const r = ratePercent / 100 / 12
  return Math.round(r === 0 ? capitalCents / months : (capitalCents * r) / (1 - (1 + r) ** -months))
}

// ── Statistiques ─────────────────────────────────────────────────────────────

export interface StatDeal {
  memberId: string
  status: DealStatus
  createdAt: string
  data: DealData
}

export interface Stats {
  estimates: number
  mandates: number
  compromises: number
  sales: number
  signedFeesHtCents: number
  soldFeesHtCents: number
  payCents: number
  mandateRate: number | null
  saleRate: number | null
  avgDays: number | null
  months: Array<{ month: string; signedCents: number; soldCents: number }>
}

const within = (iso: unknown, from: string, to: string) => {
  const d = String(iso ?? '').slice(0, 10)
  return d.length === 10 && d >= from && d <= to
}

/** Chiffres d'une période, pour toute l'agence ou un conseiller (sa part d'honoraires selon les clés de répartition). */
export function computeStats(deals: StatDeal[], from: string, to: string, member?: { id: string; rate: number }): Stats {
  const months: Stats['months'] = []
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonths(`${m}-01`, 1).slice(0, 7)) months.push({ month: m, signedCents: 0, soldCents: 0 })
  const s = { estimates: 0, mandates: 0, compromises: 0, sales: 0, signedFeesHtCents: 0, soldFeesHtCents: 0, payCents: 0 }
  let days = 0
  let timed = 0
  for (const x of deals) {
    const d = x.data
    const lines = d.split?.length ? d.split : defaultSplit(x.memberId)
    const mine = !member || x.memberId === member.id || lines.some((l) => l.memberId === member.id)
    if (!mine) continue
    const price = num(d.compromise?.priceCents) ?? dealPrice(d) ?? 0
    const total = mandateFees(price, num(d.compromise?.feesCents) ?? num(d.mandate?.feesCents) ?? 0).feesHtCents
    const parts = splitAmounts(lines, total)
    const share = member ? lines.reduce((sum, l, i) => sum + (l.memberId === member.id ? parts[i] : 0), 0) : total
    const own = !member || x.memberId === member.id
    if (own && within(d.estimate?.date, from, to)) s.estimates++
    if (own && within(d.mandate?.signedAt, from, to)) s.mandates++
    if (within(d.compromise?.signedAt, from, to) && x.status !== 'CLOSED') {
      s.compromises++
      s.signedFeesHtCents += share
      const row = months.find((r) => r.month === String(d.compromise!.signedAt).slice(0, 7))
      if (row) row.signedCents += share
    }
    if (within(d.deed?.signedAt, from, to)) {
      s.sales++
      s.soldFeesHtCents += share
      const row = months.find((r) => r.month === String(d.deed!.signedAt).slice(0, 7))
      if (row) row.soldCents += share
    }
    if (d.mandate?.signedAt && within(d.compromise?.signedAt, from, to)) {
      days += (Date.parse(String(d.compromise!.signedAt).slice(0, 10)) - Date.parse(String(d.mandate.signedAt).slice(0, 10))) / 86_400_000
      timed++
    }
  }
  return {
    ...s,
    payCents: member ? Math.round((s.soldFeesHtCents * member.rate) / 10_000) : 0,
    mandateRate: s.estimates ? Math.round((s.mandates / s.estimates) * 100) : null,
    saleRate: s.mandates ? Math.round((s.compromises / s.mandates) * 100) : null,
    avgDays: timed ? Math.round(days / timed) : null,
    months,
  }
}

// ── Messages ─────────────────────────────────────────────────────────────────

export const DEFAULT_TEMPLATES: Array<{ id: string; name: string; subject: string; body: string }> = [
  { id: 'visite', name: 'Confirmer une visite', subject: 'Votre visite : {bien}', body: 'Bonjour {client},\n\nJe vous confirme notre visite : {bien}.\n\nSi vous avez un empêchement, prévenez-moi en répondant à ce message.\n\nÀ bientôt,\n{conseiller}' },
  { id: 'relance', name: 'Relancer un acquéreur', subject: 'Où en est votre recherche ?', body: 'Bonjour {client},\n\nVotre projet d’achat est-il toujours d’actualité ? Si vos critères ont changé, répondez-moi en deux lignes : je mets votre recherche à jour.\n\nBien à vous,\n{conseiller}' },
  { id: 'bilan', name: 'Point avec le vendeur', subject: 'Votre vente : où en sommes-nous ?', body: 'Bonjour {client},\n\nJe vous propose de faire le point sur la vente de votre bien : {bien}. Quand puis-je vous appeler ?\n\nBien à vous,\n{conseiller}' },
  { id: 'recommandation', name: 'Demander une recommandation', subject: 'Un proche a un projet immobilier ?', body: 'Bonjour {client},\n\nMerci de votre confiance. Si l’un de vos proches vend ou achète, vous pouvez lui transmettre mes coordonnées.\n\nBien à vous,\n{conseiller}' },
  { id: 'anniversaire', name: 'Prendre des nouvelles', subject: 'Des nouvelles de votre logement', body: 'Bonjour {client},\n\nVoilà quelque temps que nous avons travaillé ensemble. Tout se passe bien ? Je reste disponible si vous avez une question ou un nouveau projet.\n\nBien à vous,\n{conseiller}' },
]

export const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m)

// ── Plus-value du vendeur (service-public.gouv.fr F10864, vérifiée le 15 avril 2026) ─────────────────────────────────

/** Abattements selon les années pleines de détention, en pourcentage. */
export function holdingAllowance(years: number): { tax: number; social: number } {
  const tax = years >= 22 ? 100 : years > 5 ? (years - 5) * 6 : 0
  const social = years >= 30 ? 100 : years >= 22 ? 28 + (years - 22) * 9 : years > 5 ? Math.round((years - 5) * 1.65 * 100) / 100 : 0
  return { tax, social }
}

/**
 * Estimation avant le calcul du notaire : 19 % d'impôt et 17,2 % de prélèvements sociaux, frais d'achat au réel ou 7,5 %,
 * travaux au réel ou 15 % après cinq ans. La taxe supplémentaire (au-delà de 50 000 €) est signalée, pas calculée.
 */
export function capitalGain(i: { saleCents: number; purchaseCents: number; years: number; feesCents?: number | null; worksCents?: number | null; mainHome?: boolean }) {
  const fees = i.feesCents ?? Math.round(i.purchaseCents * 0.075)
  const works = i.worksCents ?? (i.years > 5 ? Math.round(i.purchaseCents * 0.15) : 0)
  const gross = Math.max(0, i.saleCents - i.purchaseCents - fees - works)
  const exempt = i.mainHome ? 'Résidence principale : exonérée.' : i.saleCents <= 1_500_000 ? 'Prix de vente de 15 000 € ou moins : exonérée.' : null
  const a = holdingAllowance(i.years)
  const taxable = Math.round((gross * (100 - a.tax)) / 100)
  const socialBase = Math.round((gross * (100 - a.social)) / 100)
  const tax = exempt ? 0 : Math.round(taxable * 0.19)
  const social = exempt ? 0 : Math.round(socialBase * 0.172)
  return { grossCents: gross, feesCents: fees, worksCents: works, allowance: a, taxCents: tax, socialCents: social, totalCents: tax + social, exempt, surtax: !exempt && taxable > 5_000_000 }
}

// ── Diagnostics d'une vente (F10798 et F2965, vérifiées le 10 avril 2026) ────────────────────────────────────────────

export const DIAGNOSTICS: Array<{ type: string; label: string; months: number | null }> = [
  { type: 'DPE', label: 'DPE', months: 120 },
  { type: 'AUDIT', label: 'Audit énergétique', months: 60 },
  { type: 'LEAD', label: 'Plomb', months: 12 },
  { type: 'ASBESTOS', label: 'Amiante', months: null },
  { type: 'ELECTRICITY', label: 'Électricité', months: 36 },
  { type: 'GAS', label: 'Gaz', months: 36 },
  { type: 'TERMITES', label: 'Termites', months: 6 },
  { type: 'RISKS', label: 'État des risques', months: 6 },
  { type: 'SANITATION', label: 'Assainissement', months: null },
  { type: 'NOISE', label: 'Bruit des aéroports', months: null },
  { type: 'CARREZ', label: 'Mesurage loi Carrez', months: null },
]

export const diagnosticUntil = (type: string, doneAt: string): string | null => {
  const m = DIAGNOSTICS.find((x) => x.type === type)?.months
  return m ? addMonths(doneAt, m) : null
}

/** Diagnostics à prévoir d'après la fiche du bien ; les zones (termites, bruit, risques) sont à vérifier en mairie. */
export function neededDiagnostics(d: DealData): Array<{ type: string; label: string; why: string }> {
  const f = propertyFacts(d)
  const x = mainLot(d).features ?? {}
  if (f.kind !== 'APARTMENT' && f.kind !== 'HOUSE' && f.kind !== 'BUILDING') return f.kind ? [{ type: 'RISKS', label: 'État des risques', why: 'si le bien est en zone à risques' }] : []
  const year = num(x.year)
  const out: Array<[string, string]> = [['DPE', 'obligatoire pour vendre un logement']]
  if (f.kind !== 'APARTMENT' && ['E', 'F', 'G'].includes(f.dpe)) out.push(['AUDIT', `classe ${f.dpe} du DPE`])
  if (year === null || year < 1949) out.push(['LEAD', year ? 'construit avant 1949' : 'si construit avant 1949'])
  if (year === null || year <= 1997) out.push(['ASBESTOS', 'permis de construire d’avant juillet 1997'])
  out.push(['ELECTRICITY', 'si l’installation a plus de 15 ans'], ['GAS', 'si l’installation a plus de 15 ans'], ['TERMITES', 'si un arrêté préfectoral vise la commune'], ['RISKS', 'si le bien est en zone à risques'])
  if (f.kind === 'HOUSE') out.push(['SANITATION', 'si l’assainissement est individuel'])
  if (x.copro === 'Oui') out.push(['CARREZ', 'lot de copropriété'])
  return out.map(([type, why]) => ({ type, why, label: DIAGNOSTICS.find((y) => y.type === type)!.label }))
}
