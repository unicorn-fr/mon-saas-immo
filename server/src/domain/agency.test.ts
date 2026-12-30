import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as A from './agency.js'

const deal = (over: A.DealData = {}): A.DealData => ({
  lots: [{ id: 'a', main: true, kind: 'APARTMENT', address: { label: '1 rue des Tests, 34300 Agde', city: 'Agde', postalCode: '34300' }, features: { surface: 50, rooms: 3, dpe: 'F', ges: 'C' }, outdoors: [{ type: 'Balcon' }] }],
  mandate: { priceCents: 20_000_000, feesCents: 1_200_000 },
  ...over,
})

test('honoraires : net vendeur, hors taxes, taux selon qui paie', () => {
  assert.deepEqual(A.mandateFees(18_500_000, 1_740_000), { netCents: 16_760_000, feesHtCents: 1_450_000, vatCents: 290_000, ratePercent: 9.41 })
  assert.equal(A.mandateFees(10_500_000, 500_000, 'BUYER').ratePercent, 5)
})

test('barème : tranche du prix', () => {
  const s = [{ upToCents: 10_000_000, fixedCents: 700_000 }, { percent: 5 }]
  assert.equal(A.scaleFees(s, 10_000_000), 700_000)
  assert.equal(A.scaleFees(s, 20_000_000), 1_000_000)
  assert.equal(A.scaleFees([], 1), null)
})

test('clés de répartition : total 100 %, au centime', () => {
  const l = [{ memberId: 'a', side: 'ENTRY' as const, percent: 33.33 }, { memberId: 'b', side: 'EXIT' as const, percent: 66.67 }]
  assert.equal(A.splitError(l), null)
  assert.equal(A.splitAmounts(l, 100_001).reduce((x, y) => x + y), 100_001)
  assert.match(A.splitError([l[0]])!, /100 %/)
})

test('statut déduit des étapes', () => {
  assert.equal(A.dealStatus(deal(), false), 'ESTIMATE')
  assert.equal(A.dealStatus(deal({ mandate: { signedAt: '2026-12-01' } }), false), 'AVAILABLE')
  assert.equal(A.dealStatus(deal({ mandate: { signedAt: '2026-12-01' } }), true), 'OFFER')
  assert.equal(A.dealStatus(deal({ compromise: { signedAt: '2026-12-02' }, deed: { signedAt: '2027-02-02' } }), true), 'SOLD')
})

test('mandat : échéance et fin de l’exclusivité', () => {
  assert.deepEqual(A.mandateDates({ signedAt: '2026-11-30', months: 12, type: 'EXCLUSIVE' }), { end: '2027-11-30', exclusivityEnd: '2027-02-28' })
  assert.equal(A.mandateDates({ signedAt: '2026-11-30', months: 12, type: 'SIMPLE' }).exclusivityEnd, null)
})

test('rétractation : dix jours, reportés au jour ouvrable suivant', () => {
  assert.equal(A.coolingOffEnd('2026-12-04'), '2026-12-14')
  assert.equal(A.coolingOffEnd('2026-12-15'), '2026-12-28') // le 25 est férié, puis samedi et dimanche
  assert.ok(A.frenchHolidays(2027).includes('2027-03-29'))
})

test('rapprochement : budget à 5 % près, ville, extérieur', () => {
  const p = { id: '1', kinds: ['APARTMENT'], budgetMaxCents: 19_100_000, places: 'agde', outdoor: true }
  assert.equal(A.matches(p, deal()), true)
  assert.equal(A.matches({ ...p, budgetMaxCents: 18_000_000 }, deal()), false)
  assert.equal(A.matches({ ...p, places: '30' }, deal()), false)
  assert.equal(A.matches({ ...p, active: false }, deal()), false)
})

test('vigilance : raisons données', () => {
  assert.equal(A.vigilance({ taxCountry: 'France', pep: 'NO' }).level, 'SIMPLE')
  assert.equal(A.vigilance({ pep: 'YES' }).level, 'REINFORCED')
  assert.equal(A.vigilance({ taxCountry: 'Belgique' }).level, 'STANDARD')
})

test('DVF : une vente de deux logements est écartée, la dépendance non', () => {
  const head = 'id_mutation,date_mutation,nature_mutation,valeur_fonciere,adresse_numero,adresse_nom_voie,type_local,surface_reelle_bati,nombre_pieces_principales,longitude,latitude'
  const rows = ['1,2025-01-03,Vente,100000,9,"AV A, B",Appartement,50,2,3.5,43.3', '1,2025-01-03,Vente,100000,9,"AV A, B",Dépendance,,0,3.5,43.3', '2,2025-01-03,Vente,300000,1,R,Appartement,50,2,3.5,43.3', '2,2025-01-03,Vente,300000,1,R,Appartement,60,2,3.5,43.3']
  const s = A.parseDvf([head, ...rows].join('\n'))
  assert.equal(s.length, 1)
  assert.equal(s[0].address, '9 AV A, B')
})

test('estimation : quartiles, au moins cinq ventes', () => {
  const s = [2000, 2100, 2200, 2300, 2400, 2500, 2600, 2700].map((ppm, i) => ({ id: String(i), date: '2025-01-01', kind: 'APARTMENT' as const, surface: 50, priceCents: ppm * 50 * 100, rooms: 2, address: '', lat: 43.3, lon: 3.5 }))
  const r = A.estimateFromSales(s, { kind: 'APARTMENT', surface: 50, lat: 43.3, lon: 3.5 })!
  assert.equal(r.count, 8)
  assert.equal(r.midCents, 11_750_000)
  assert.ok(r.minCents < r.midCents && r.midCents < r.maxCents)
  assert.equal(A.estimateFromSales(s.slice(0, 4), { kind: 'APARTMENT', surface: 50, lat: null, lon: null }), null)
})

test('annonce : mentions et manques', () => {
  const r = A.adLegal(deal(), {})
  assert.ok(r.lines.includes('Logement à consommation énergétique excessive.'))
  assert.deepEqual(r.missing, ['les dépenses d’énergie du DPE'])
  assert.match(A.draftAd(deal()).hook, /Appartement 3 pièces, 50 m² avec balcon à Agde/)
})

test('compte rendu automatique : J14, J28, J60, J90, sans rattrapage', () => {
  const r = { firstSentAt: '2026-12-01', sent: [] as A.Json[] }
  assert.equal(A.reportDue(r, 'AVAILABLE', '2026-12-14'), null)
  assert.equal(A.reportDue(r, 'AVAILABLE', '2026-12-15'), 14)
  assert.equal(A.reportDue({ ...r, sent: [{ day: 14 }] }, 'AVAILABLE', '2026-12-16'), null)
  assert.equal(A.reportDue(r, 'OFFER', '2026-12-15'), null)
  assert.equal(A.reportDue(r, 'AVAILABLE', '2026-12-25'), null)
})

test('plus-value : abattements et exonérations', () => {
  assert.deepEqual(A.holdingAllowance(5), { tax: 0, social: 0 })
  assert.deepEqual(A.holdingAllowance(21), { tax: 96, social: 26.4 })
  assert.deepEqual(A.holdingAllowance(22), { tax: 100, social: 28 })
  assert.deepEqual(A.holdingAllowance(30), { tax: 100, social: 100 })
  const g = A.capitalGain({ saleCents: 20_000_000, purchaseCents: 10_000_000, years: 3 })
  assert.equal(g.grossCents, 9_250_000)
  assert.equal(g.taxCents, 1_757_500)
  assert.equal(g.surtax, true)
  assert.equal(A.capitalGain({ saleCents: 20_000_000, purchaseCents: 10_000_000, years: 3, mainHome: true }).totalCents, 0)
})

test('diagnostics : validité et besoins', () => {
  assert.equal(A.diagnosticUntil('RISKS', '2026-08-31'), '2027-02-28')
  assert.equal(A.diagnosticUntil('ASBESTOS', '2026-08-31'), null)
  const t = A.neededDiagnostics(deal({ lots: [{ id: 'a', main: true, kind: 'HOUSE', features: { year: 2005, dpe: 'G' } }] })).map((x) => x.type)
  assert.ok(t.includes('AUDIT') && !t.includes('LEAD') && !t.includes('ASBESTOS'))
})

test('statistiques : part du conseiller et rémunération', () => {
  const d = deal({ estimate: { date: '2026-10-01' }, mandate: { priceCents: 20_000_000, feesCents: 1_200_000, signedAt: '2026-10-10' }, compromise: { signedAt: '2026-11-09' }, deed: { signedAt: '2026-12-20' }, split: [{ memberId: 'a', side: 'ENTRY', percent: 40 }, { memberId: 'b', side: 'EXIT', percent: 60 }] })
  const deals = [{ memberId: 'a', status: 'SOLD' as const, createdAt: '2026-10-01', data: d }]
  const all = A.computeStats(deals, '2026-01-01', '2026-12-31')
  assert.equal(all.soldFeesHtCents, 1_000_000)
  assert.equal(all.months.length, 12)
  assert.equal(all.avgDays, 30)
  const b = A.computeStats(deals, '2026-01-01', '2026-12-31', { id: 'b', rate: 4000 })
  assert.equal(b.soldFeesHtCents, 600_000)
  assert.equal(b.payCents, 240_000)
  assert.equal(b.mandates, 0)
})
