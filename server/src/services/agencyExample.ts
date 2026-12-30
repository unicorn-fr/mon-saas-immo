import { readFile } from 'node:fs/promises'
import type { Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { addDays, dealStatus, defaultSplit, type DealData, type Json } from '../domain/agency.js'
import { today } from './agency.js'

/** Agence d'exemple : personnes, adresses et montants inventés, pour découvrir chaque écran rempli. */
export async function seedExample(agencyId: string, memberId: string, actor: string) {
  const t = today()
  const ago = (n: number) => addDays(t, -n)
  const at = (days: number, hour: number) => new Date(`${addDays(t, days)}T${String(hour).padStart(2, '0')}:00:00+01:00`)
  const client = (firstName: string, lastName: string, extra: Json = {}, civility = 'Madame') =>
    prisma.agencyClient.create({
      data: { agencyId, memberId, name: `${firstName} ${lastName}`, email: `${firstName}.${lastName}@example.fr`.toLowerCase().normalize('NFD').replace(/[^a-z@.]/g, ''), phone: null, data: { kind: 'PERSON', civility, firstName, lastName, example: true, priority: 'Moyenne', consent: { communications: true }, ...extra } as Prisma.InputJsonObject },
    })
  const search = (label: string, x: Json) => ({ id: label.toLowerCase().replace(/\W+/g, '-'), label, active: true, ...x })
  const [vera, omar, lise, noe, ines, paul] = await Promise.all([
    client('Véra', 'Exemple', { birthDate: '1961-04-12', birthPlace: 'Nîmes', nationality: 'française', maritalStatus: 'Mariée', profession: 'Retraitée', address: { label: '4 rue des Essais, 34300 Agde' } }),
    client('Omar', 'Modèle', { profession: 'Artisan' }, 'Monsieur'),
    client('Lise', 'Essai', { profession: 'Infirmière' }),
    client('Noé', 'Témoin', { priority: 'Haute', searches: [search('Appartement à Agde', { kinds: ['APARTMENT'], budgetMaxCents: 21_000_000, surfaceMin: 40, places: 'Agde' })] }, 'Monsieur'),
    client('Inès', 'Fictive', { investor: true, searches: [search('Investissement', { kinds: ['APARTMENT', 'PARKING'], budgetMaxCents: 25_000_000 })] }),
    client('Paul', 'Démo', { searches: [search('Maison familiale', { kinds: ['HOUSE'], budgetMaxCents: 42_000_000, bedroomsMin: 3 })] }, 'Monsieur'),
  ])
  // Codes officiels des deux communes : la recherche des ventes réelles marche aussi dans l'exemple.
  const insee: Record<string, string> = { Agde: '34003', Vias: '34332' }
  const lot = (kind: string, label: string, postalCode: string, city: string, lat: number, lon: number, features: Json, rooms: Json[] = [], outdoors: Json[] = []) => ({ id: 'principal', main: true, kind, address: { label: `${label}, ${postalCode} ${city}`, postalCode, city, inseeCode: insee[city], lat, lon }, features, rooms, outdoors, instructions: 'Prévenir la veille. Clés à l’agence.' })
  const rows: Array<{ sellers: string[]; buyers?: string[]; accepted?: boolean; age: number; data: DealData }> = [
    {
      sellers: [vera.id],
      age: 40,
      data: {
        lots: [lot('APARTMENT', '12 quai des Exemples', '34300', 'Agde', 43.3108, 3.4758, { surface: 52, rooms: 3, bedrooms: 2, floor: '2', year: 1998, dpe: 'C', ges: 'B', energyMin: 780, energyMax: 1090, energyYear: 2023, heating: 'Électrique', view: 'Fleuve', condition: 'Bon état', copro: 'Oui', coproLots: 24, coproShare: 1150, coproLot: '14', availability: 'Libre' }, [{ type: 'Séjour', surface: 22 }, { type: 'Chambre', surface: 11 }, { type: 'Chambre', surface: 10 }, { type: 'Salle d’eau', surface: 5 }], [{ type: 'Balcon', surface: 6 }])],
        estimate: { date: ago(38), minCents: 17_800_000, midCents: 18_900_000, maxCents: 19_900_000, priceCents: 19_200_000, reason: 'Bel étage avec vue, balcon, copropriété bien tenue.' },
        mandate: { number: 1, type: 'EXCLUSIVE', months: 12, priceCents: 19_500_000, feesCents: 1_100_000, feesPayer: 'SELLER', place: 'Agde', signedAt: ago(30) },
        ad: { hook: 'Appartement 3 pièces avec balcon et vue sur le fleuve', description: 'Au deuxième étage d’une petite copropriété, cet appartement de 52 m² donne sur le fleuve. Le séjour de 22 m² ouvre sur un balcon. Deux chambres au calme, une salle d’eau et des rangements complètent le plan. Commerces et marché à cinq minutes à pied.', photos: [] },
      },
    },
    { sellers: [omar.id], age: 6, data: { lots: [lot('HOUSE', '3 chemin des Modèles', '34450', 'Vias', 43.3125, 3.4181, { surface: 96, rooms: 4, bedrooms: 3, land: 420, year: 1986, dpe: 'D', ges: 'C' }, [], [{ type: 'Jardin', surface: 300 }])], estimate: { date: ago(4), priceCents: 32_500_000 } } },
    {
      sellers: [lise.id],
      buyers: [ines.id],
      accepted: true,
      age: 95,
      data: {
        lots: [lot('APARTMENT', '7 allée des Témoins', '34300', 'Agde', 43.2797, 3.5106, { surface: 31, rooms: 2, bedrooms: 1, floor: '1', year: 1979, dpe: 'E', ges: 'C', availability: 'Libre' }, [], [{ type: 'Terrasse', surface: 9 }])],
        estimate: { date: ago(94), priceCents: 12_800_000 },
        mandate: { number: 2, type: 'SIMPLE', months: 6, priceCents: 12_900_000, feesCents: 800_000, feesPayer: 'SELLER', place: 'Agde', signedAt: ago(88) },
        compromise: { createdAt: ago(20), signedAt: ago(15), notifiedAt: ago(14), coolingOffEnd: ago(3), priceCents: 12_600_000, feesCents: 800_000, conditions: [{ id: 'pret', label: 'Obtention du prêt', dueAt: addDays(t, 30) }], escrow: { amountCents: 600_000, holder: 'le notaire du vendeur' } },
        deed: { expectedAt: addDays(t, 60) },
      },
    },
  ]
  const ids: string[] = []
  // Photos libres de droits (Pexels), partagées par tous les espaces d'exemple.
  const shots = [['edl', 'salon'], ['interieur'], ['facade', 'fauteuil']]
  for (const [i, r] of rows.entries()) {
    const data: DealData = { photos: [], split: defaultSplit(memberId), ...r.data }
    const d = await prisma.agencyDeal.create({ data: { agencyId, memberId, ref: String(i + 1).padStart(5, '0'), status: dealStatus(data, Boolean(r.accepted)), sellerIds: r.sellers, buyerIds: r.buyers ?? [], data: data as Prisma.InputJsonObject, createdAt: at(-r.age, 9) } })
    ids.push(d.id)
    const photos: string[] = []
    for (const name of shots[i]) {
      const bytes = await readFile(new URL(`../../assets/example/${name}.jpg`, import.meta.url))
      const f = await prisma.agencyFile.create({ data: { agencyId, dealId: d.id, category: 'PHOTO', name: `${name}.jpg`, mimeType: 'image/jpeg', sizeBytes: bytes.length, data: new Uint8Array(bytes) }, select: { id: true } })
      photos.push(f.id)
    }
    await prisma.agencyDeal.update({ where: { id: d.id }, data: { data: { ...data, photos, ...(data.ad ? { ad: { ...data.ad, photos } } : {}) } as unknown as Prisma.InputJsonObject } })
    await prisma.agencyEvent.create({ data: { agencyId, dealId: d.id, actor, action: 'Dossier créé (exemple)', createdAt: at(-r.age, 9) } })
  }
  await prisma.agency.update({ where: { id: agencyId }, data: { dealSeq: 3, mandateSeq: 2 } })
  await prisma.agencyAppointment.createMany({
    data: [
      { agencyId, memberId, kind: 'VISIT', title: 'Visite', startsAt: at(1, 10), dealId: ids[0], clientId: noe.id },
      { agencyId, memberId, kind: 'VISIT', title: 'Visite', startsAt: at(-5, 14), doneAt: at(-5, 15), dealId: ids[0], clientId: ines.id, data: { feedback: 'Aime la vue, trouve la cuisine petite.' } },
      { agencyId, memberId, kind: 'ESTIMATE', title: 'Rendre l’estimation', startsAt: at(2, 16), dealId: ids[1], clientId: omar.id },
      { agencyId, memberId, kind: 'REMINDER', title: 'Rappeler au sujet de son budget', startsAt: at(0, 17), clientId: paul.id },
    ],
  })
  await prisma.agencyOffer.create({ data: { agencyId, memberId, dealId: ids[2], clientId: ines.id, amountCents: 12_600_000, status: 'ACCEPTED', decidedAt: at(-22, 9), createdAt: at(-24, 9) } })
  await prisma.agencyOffer.create({ data: { agencyId, memberId, dealId: ids[0], clientId: ines.id, amountCents: 18_600_000, createdAt: at(-2, 9), data: { validUntil: addDays(t, 6) } } })
  await prisma.agencyProspect.createMany({
    data: [
      { agencyId, memberId, kind: 'BUYER', name: 'Zoé Imaginaire', email: 'zoe.imaginaire@example.fr', source: 'Leboncoin', data: { message: 'Bonjour, l’appartement est-il toujours disponible ?', search: { kinds: ['APARTMENT'], budgetMaxCents: 20_000_000, places: 'Agde' } } },
      { agencyId, memberId, kind: 'SELLER', name: 'Luc Supposé', email: 'luc.suppose@example.fr', source: 'Recommandation', data: { message: 'Je voudrais faire estimer ma maison.' } },
    ],
  })
}
