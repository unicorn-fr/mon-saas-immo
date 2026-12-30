export type Json = Record<string, any>
export type Status = 'ESTIMATE' | 'AVAILABLE' | 'OFFER' | 'COMPROMISE' | 'SIGNED' | 'SOLD' | 'CLOSED'
export const STATUS: Record<Status, string> = { ESTIMATE: 'Estimation en cours', AVAILABLE: 'Disponible', OFFER: 'Offre acceptée', COMPROMISE: 'Compromis à signer', SIGNED: 'Compromis signé', SOLD: 'Vendu', CLOSED: 'Sans suite' }
export const STATUS_TONE: Record<Status, 'green' | 'copper' | 'fir' | 'dark' | undefined> = { ESTIMATE: undefined, AVAILABLE: 'green', OFFER: 'copper', COMPROMISE: 'copper', SIGNED: 'copper', SOLD: 'dark', CLOSED: undefined }
export const KINDS: Array<[string, string]> = [['APARTMENT', 'Appartement'], ['HOUSE', 'Maison'], ['PARKING', 'Stationnement'], ['LAND', 'Terrain'], ['BUILDING', 'Immeuble'], ['COMMERCIAL', 'Local']]
export const kindName = (k: string | null | undefined) => KINDS.find(([v]) => v === k)?.[1] ?? 'Bien'

export interface Member { id: string; name: string; email: string; phone: string | null; role: 'DIRECTOR' | 'AGENT'; rate: number | null; accepted: boolean; revoked: boolean }
export interface Me {
  user: { id: string; email: string; emailVerified: boolean }
  hasEmail: boolean
  agency: { id: string; name: string; data: Json } | null
  member: { id: string; name: string; phone: string | null; role: 'DIRECTOR' | 'AGENT'; rate: number } | null
  members: Member[]
  templates: Array<{ id: string; name: string; subject: string; body: string }>
  invitations: Array<{ id: string; agency: string }>
  prospects: number
}
export interface Ref { id: string; name: string }
export interface DealRow {
  id: string; ref: string; memberId: string; status: Status; createdAt: string; updatedAt: string
  sellers: Ref[]; buyers: Ref[]; kycOk: boolean; photo: string | null
  property: { kind: string | null; kindLabel: string; address: string; city: string; postalCode: string; inseeCode: string; lat: number | null; lon: number | null; surface: number | null; rooms: number | null; bedrooms: number | null; outdoors: string[]; parking: boolean; dpe: string; ges: string }
  availability: string; priceCents: number | null
  estimate: { date: string | null; priceCents: number | null } | null
  mandate: { number: number | null; type: string | null; signedAt: string | null; amendedAt: string | null } | null
  offMarket: boolean; favorite: boolean; online: boolean
  compromise: { createdAt: string | null; signedAt: string | null; conditions: Json[]; coolingOffEnd: string | null; fileId: string | null } | null
  deed: { expectedAt: string | null; signedAt: string | null } | null
}
export interface Appt { id: string; kind: string; title: string; startsAt: string; doneAt: string | null; memberId: string; client: Ref | null; deal: { id: string; ref: string; address: string } | null; data: Json }
export interface Offer { id: string; amountCents: number; status: 'PENDING' | 'ACCEPTED' | 'REFUSED' | 'WITHDRAWN'; createdAt: string; decidedAt: string | null; client: Ref; data: Json }
export interface FileRow { id: string; name: string; category: string; mimeType: string; sizeBytes: number; createdAt: string }
export interface EventRow { id: string; actor: string; action: string; data: Json | null; createdAt: string }
export interface MessageRow { id: string; to: string; subject: string; kind: string; method: string; sentAt: string }
export interface ClientFull { id: string; name: string; email: string | null; phone: string | null; memberId: string; data: Json; createdAt: string; updatedAt: string }
export interface Deal extends DealRow {
  data: Json; adCode: string | null; people: ClientFull[]; visits: Appt[]; offers: Offer[]; files: FileRow[]; events: EventRow[]; messages: MessageRow[]
  next: { label: string; page: string } | null
  dates: { end: string | null; exclusivityEnd: string | null }
  fees: { netCents: number; feesHtCents: number; vatCents: number; ratePercent: number; scaleCents: number | null } | null
  legal: { lines: string[]; missing: string[] }
  checks: Array<{ ok: boolean; label: string }>
  diagnosticTypes: Array<{ type: string; label: string }>
  neededDiagnostics: Array<{ type: string; label: string; why: string }>
  adUrl: string | null
}
export interface ClientRow { id: string; name: string; email: string | null; phone: string | null; memberId: string; kind: string; priority: string; investor: boolean; consent: boolean; status: string; createdAt: string; updatedAt: string }
export const APPT: Record<string, string> = { VISIT: 'Visite', ESTIMATE: 'Rendez-vous d’estimation', SIGNING: 'Signature', MEETING: 'Rendez-vous', REMINDER: 'Rappel' }
