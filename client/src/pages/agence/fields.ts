import type { F } from './ui'
import type { Json } from './types'

/** Contenu des fiches : un champ par ligne. Ajouter un champ ici suffit, il est enregistré et relu tout seul. */
const housing = (v: Json) => v.kind !== 'PARKING' && v.kind !== 'LAND'
const built = (v: Json) => v.kind !== 'LAND'
const copro = (v: Json) => v.features?.copro === 'Oui'
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
const HEAT = ['Électrique', 'Gaz de ville', 'Pompe à chaleur', 'Fioul', 'Bois ou granulés', 'Réseau de chaleur', 'Aucun']
const SHARE = ['Individuel', 'Collectif']

export const ADDRESS: F[] = [
  { k: 'address', l: 'Adresse du bien', t: 'address', w: 8 },
  { k: 'address.extra', l: 'Complément', w: 4, hint: 'Résidence, bâtiment, porte' },
  { k: 'address.district', l: 'Quartier', w: 4 },
  { k: 'address.adCity', l: 'Ville affichée dans l’annonce', w: 4, hint: 'Si elle diffère' },
  { k: 'address.country', l: 'Pays', w: 4 },
]

export const FEATURES: F[] = [
  { k: 'features.subtype', l: 'Sous-type', t: 'pick', o: ['Studio', 'Duplex', 'Rez-de-jardin', 'Dernier étage', 'Villa', 'Maison de village', 'Mas', 'Mitoyenne', 'Box fermé', 'Place extérieure', 'Place en sous-sol', 'Autre'], w: 3 },
  { k: 'features.surface', l: 'Surface habitable', t: 'num', s: 'm²', if: housing },
  { k: 'features.surface', l: 'Surface', t: 'num', s: 'm²', if: (v) => !housing(v) },
  { k: 'features.carrez', l: 'Surface loi Carrez', t: 'num', s: 'm²', if: housing },
  { k: 'features.land', l: 'Terrain', t: 'num', s: 'm²', if: (v) => v.kind !== 'APARTMENT' && v.kind !== 'PARKING' },
  { k: 'features.length', l: 'Longueur', t: 'num', s: 'm', if: (v) => v.kind === 'PARKING' },
  { k: 'features.width', l: 'Largeur', t: 'num', s: 'm', if: (v) => v.kind === 'PARKING' },
  { k: 'features.spot', l: 'Emplacement', w: 3, if: (v) => v.kind === 'PARKING' },
  { k: 'features.rooms', l: 'Pièces', t: 'num', if: housing },
  { k: 'features.bedrooms', l: 'Chambres', t: 'num', if: housing },
  { k: 'features.floor', l: 'Étage', w: 3, if: built },
  { k: 'features.floors', l: 'Nombre d’étages', t: 'num', if: built },
  { k: 'features.elevator', l: 'Ascenseur', t: 'yesno', w: 3, if: built },
  { k: 'features.through', l: 'Traversant', t: 'yesno', w: 3, if: housing },
  { k: 'features.view', l: 'Vue', w: 3, if: housing },
  { k: 'features.year', l: 'Année de construction', t: 'num', if: built },
  { k: 'features.condition', l: 'État intérieur', t: 'pick', o: ['Neuf', 'Très bon état', 'Bon état', 'À rafraîchir', 'À rénover'], w: 3, if: built },
  { k: 'features.outside', l: 'État extérieur', t: 'pick', o: ['Très bon état', 'Bon état', 'À rafraîchir', 'À rénover'], w: 3, if: built },
  { k: 'features.details', l: 'Précisions', t: 'area', rows: 2 },
  { k: 'h1', l: 'Énergie', t: 'title', if: housing },
  { k: 'features.dpe', l: 'Classe DPE', t: 'pick', o: LETTERS, w: 2, if: housing },
  { k: 'features.ges', l: 'Classe GES', t: 'pick', o: LETTERS, w: 2, if: housing },
  { k: 'features.energyMin', l: 'Dépenses mini', t: 'num', s: '€', w: 3, hint: 'Par an, écrites sur le DPE', if: housing },
  { k: 'features.energyMax', l: 'Dépenses maxi', t: 'num', s: '€', w: 3, hint: 'Par an, écrites sur le DPE', if: housing },
  { k: 'features.energyYear', l: 'Prix de', t: 'num', w: 2, hint: 'Année', if: housing },
  { k: 'features.heating', l: 'Chauffage', t: 'pick', o: HEAT, w: 3, if: housing },
  { k: 'features.heatingShare', l: 'Allocation', t: 'pick', o: SHARE, w: 3, if: housing },
  { k: 'features.heatingMode', l: 'Diffusion', t: 'pick', o: ['Radiateurs', 'Plancher chauffant', 'Air soufflé', 'Convecteurs'], w: 3, if: housing },
  { k: 'features.heatingCost', l: 'Coût annuel', t: 'num', s: '€', if: housing },
  { k: 'features.water', l: 'Eau chaude', t: 'pick', o: ['Chauffe-eau électrique', 'Chaudière', 'Thermodynamique', 'Solaire'], w: 3, if: housing },
  { k: 'features.waterShare', l: 'Allocation eau chaude', t: 'pick', o: SHARE, w: 3, if: housing },
  { k: 'features.fireplace', l: 'Cheminée', t: 'yesno', w: 3, if: housing },
  { k: 'features.aircon', l: 'Climatisation', t: 'yesno', w: 3, if: housing },
  { k: 'h2', l: 'Charges et travaux', t: 'title' },
  { k: 'features.propertyTax', l: 'Taxe foncière', t: 'num', s: '€' },
  { k: 'features.charges', l: 'Charges annuelles', t: 'num', s: '€' },
  { k: 'features.chargesDetail', l: 'Ce qu’elles comprennent', w: 6 },
  { k: 'features.worksVoted', l: 'Travaux votés', t: 'yesno', w: 3 },
  { k: 'features.worksCost', l: 'Montant', t: 'num', s: '€', if: (v) => v.features?.worksVoted === 'Oui' },
  { k: 'features.worksKind', l: 'Nature des travaux', w: 6, if: (v) => v.features?.worksVoted === 'Oui' },
  { k: 'h3', l: 'Copropriété', t: 'title' },
  { k: 'features.copro', l: 'En copropriété', t: 'yesno', w: 3 },
  { k: 'features.coproTrouble', l: 'Procédure en cours', t: 'yesno', w: 3, if: copro },
  { k: 'features.coproLot', l: 'Numéro du lot', w: 3, if: copro },
  { k: 'features.coproLots', l: 'Nombre de lots', t: 'num', if: copro },
  { k: 'features.coproShare', l: 'Charges moyennes par an', t: 'num', s: '€', hint: 'Payées par le vendeur', if: copro },
  { k: 'features.coproNumber', l: 'Immatriculation', w: 3, if: copro },
  { k: 'features.coproParts', l: 'Quote-part (tantièmes)', w: 3, if: copro },
  { k: 'features.meeting', l: 'Dernière assemblée', t: 'date', w: 3, if: copro },
  { k: 'features.syndic', l: 'Syndic', w: 6, if: copro },
  { k: 'h4', l: 'Cadastre et disponibilité', t: 'title' },
  { k: 'features.fiscalId', l: 'Identifiant fiscal', w: 3 },
  { k: 'features.cadPrefix', l: 'Préfixe', w: 2 },
  { k: 'features.cadSection', l: 'Section', w: 2 },
  { k: 'features.cadNumber', l: 'Numéro', w: 2 },
  { k: 'features.cadArea', l: 'Contenance', t: 'num', s: 'm²' },
  { k: 'features.cadPlace', l: 'Lieu-dit', w: 4 },
  { k: 'features.availability', l: 'Disponibilité', t: 'pick', o: ['Libre', 'Occupé par le vendeur', 'Loué'], w: 4 },
  { k: 'features.availableOn', l: 'Libre le', t: 'date', w: 4 },
]
export const ROOMS = ['Séjour', 'Séjour avec cuisine', 'Cuisine', 'Chambre', 'Bureau', 'Salle de bain', 'Salle d’eau', 'Toilettes', 'Entrée', 'Couloir', 'Buanderie', 'Cellier', 'Cave', 'Grenier', 'Autre']
export const OUTDOORS = ['Balcon', 'Terrasse', 'Loggia', 'Jardin', 'Cour', 'Piscine', 'Garage', 'Abri', 'Dépendance']
export const FACING = ['Nord', 'Nord-Est', 'Est', 'Sud-Est', 'Sud', 'Sud-Ouest', 'Ouest', 'Nord-Ouest']

const person = (v: Json) => v.kind !== 'COMPANY'
const company = (v: Json) => v.kind === 'COMPANY'
export const CLIENT: F[] = [
  { k: 'kind', l: 'Le client est', t: 'choice', o: [['PERSON', 'Une personne'], ['COMPANY', 'Une société']] },
  { k: 'company', l: 'Nom de la société', w: 6, if: company },
  { k: 'companyForm', l: 'Forme', t: 'pick', o: ['SCI', 'SARL', 'SAS', 'SA', 'Association', 'Indivision', 'Autre'], w: 3, if: company },
  { k: 'siret', l: 'SIRET', w: 3, if: company },
  { k: 'civility', l: 'Civilité', t: 'pick', o: ['Madame', 'Monsieur'], w: 2 },
  { k: 'firstName', l: 'Prénom', w: 5 },
  { k: 'lastName', l: 'Nom', w: 5 },
]
export const CLIENT_MORE: F[] = [
  { k: 'c1', l: 'État civil', t: 'title', if: person },
  { k: 'birthDate', l: 'Date de naissance', t: 'date', w: 3, if: person },
  { k: 'birthPlace', l: 'Ville de naissance', w: 3, if: person },
  { k: 'nationality', l: 'Nationalité', w: 3, if: person },
  { k: 'maritalStatus', l: 'Situation', t: 'pick', o: ['Célibataire', 'Marié(e)', 'Pacsé(e)', 'Divorcé(e)', 'Veuf ou veuve'], w: 3, if: person },
  { k: 'sector', l: 'Secteur d’activité', w: 6 },
  { k: 'profession', l: 'Profession', w: 6, if: person },
  { k: 'c2', l: 'Adresse', t: 'title' },
  { k: 'address', l: 'Adresse', t: 'address', w: 8 },
  { k: 'address.extra', l: 'Complément', w: 4 },
  { k: 'address.country', l: 'Pays', w: 4 },
  { k: 'address.district', l: 'Quartier', w: 4 },
  { k: 'landline', l: 'Téléphone fixe', t: 'tel', w: 4 },
  { k: 'c3', l: 'Facturation électronique', t: 'title' },
  { k: 'vatPayer', l: 'Assujetti à la TVA', t: 'yesno', w: 4 },
  { k: 'siren', l: 'SIREN', w: 4, if: (v) => v.vatPayer === 'Oui' },
  { k: 'vatNumber', l: 'TVA intracommunautaire', w: 4, if: (v) => v.vatPayer === 'Oui' },
  { k: 'invoiceId', l: 'Identifiant d’adressage', w: 4, if: (v) => v.vatPayer === 'Oui' },
  { k: 'paperInvoice', l: 'Facturation papier exceptionnelle', t: 'tick', if: (v) => v.vatPayer === 'Oui' },
  { k: 'c4', l: 'Suivi', t: 'title' },
  { k: 'priority', l: 'Urgence du projet', t: 'choice', o: [['Basse', 'Basse'], ['Moyenne', 'Moyenne'], ['Haute', 'Haute']], w: 6 },
  { k: 'investor', l: 'Client investisseur', t: 'tick', w: 6 },
  { k: 'origin', l: 'Origine du contact', t: 'pick', o: ['Annonce en ligne', 'Leboncoin', 'SeLoger', 'Bien’ici', 'Vitrine', 'Panneau', 'Recommandation', 'Prospection', 'Ancien client', 'Réseaux sociaux', 'Autre'], w: 4 },
  { k: 'originDetail', l: 'Détails', w: 8 },
  { k: 'c5', l: 'Consentement', t: 'title' },
  { k: 'consent.communications', l: 'Accepte de recevoir les biens et les messages de l’agence', t: 'tick' },
  { k: 'consent.partners', l: 'Accepte la transmission de ses coordonnées à des partenaires (courtier, notaire)', t: 'tick' },
]

export const SEARCH: F[] = [
  { k: 'label', l: 'Nom de la recherche', w: 12 },
  { k: 'kinds', l: 'Type de bien', t: 'multi', o: [['APARTMENT', 'Appartement'], ['HOUSE', 'Maison'], ['PARKING', 'Stationnement'], ['LAND', 'Terrain'], ['BUILDING', 'Immeuble'], ['COMMERCIAL', 'Local']] },
  { k: 'budgetMinCents', l: 'Budget minimum', t: 'money', w: 6 },
  { k: 'budgetMaxCents', l: 'Budget maximum', t: 'money', w: 6 },
  { k: 'surfaceMin', l: 'Surface min.', t: 'num', s: 'm²' },
  { k: 'surfaceMax', l: 'Surface max.', t: 'num', s: 'm²' },
  { k: 'roomsMin', l: 'Pièces min.', t: 'num' },
  { k: 'bedroomsMin', l: 'Chambres min.', t: 'num' },
  { k: 'places', l: 'Villes ou codes postaux', w: 12, hint: 'Séparés par une virgule. Vide : partout.' },
  { k: 'outdoor', l: 'Avec un extérieur', t: 'tick', w: 6 },
  { k: 'parking', l: 'Avec un stationnement', t: 'tick', w: 6 },
  { k: 'note', l: 'Précisions', t: 'area', rows: 2 },
]

export const SELLER_PROFILE: F[] = [
  { k: 's1', l: 'Son passé immobilier', t: 'title' },
  { k: 'bought', l: 'A déjà acheté', t: 'yesno', w: 4 },
  { k: 'sold', l: 'A déjà vendu', t: 'yesno', w: 4 },
  { k: 'otherHomes', l: 'Possède d’autres biens', t: 'yesno', w: 4 },
  { k: 'agencyPast', l: 'Son expérience avec les agences', t: 'area', rows: 2 },
  { k: 'owners', l: 'Qui est propriétaire', w: 6 },
  { k: 'visitsBefore', l: 'Visites déjà faites', t: 'num', w: 6 },
  { k: 'whyBought', l: 'Pourquoi avoir choisi ce bien', t: 'area', rows: 2 },
  { k: 'strengths', l: 'Points forts selon lui', t: 'area', rows: 2, w: 6 },
  { k: 'weaknesses', l: 'Points faibles selon lui', t: 'area', rows: 2, w: 6 },
  { k: 's2', l: 'Aujourd’hui', t: 'title' },
  { k: 'whySell', l: 'Pourquoi vend-il', t: 'area', rows: 2 },
  { k: 'sellFirst', l: 'Doit vendre avant d’acheter', t: 'yesno', w: 4 },
  { k: 'steps', l: 'Démarches faites ou prévues', w: 8 },
  { k: 'expectations', l: 'Ce qu’il attend de vous', t: 'area', rows: 2 },
  { k: 's3', l: 'La suite', t: 'title' },
  { k: 'project', l: 'Son projet de vie', t: 'area', rows: 2 },
  { k: 'progress', l: 'Où en est-il', w: 6 },
  { k: 'plannedDate', l: 'Vente souhaitée pour le', t: 'date', w: 3 },
  { k: 'fallback', l: 'Solution de repli', w: 3 },
  { k: 's4', l: 'Votre lecture', t: 'title' },
  { k: 'motivation', l: 'Motivation', t: 'choice', o: [['Urgente', 'Urgente'], ['Forte', 'Forte'], ['Réfléchie', 'Réfléchie'], ['Incertaine', 'Incertaine']], w: 6 },
  { k: 'phase', l: 'Où en est sa décision', t: 'choice', o: [['Se renseigne', 'Se renseigne'], ['Compare', 'Compare les agences'], ['Prêt', 'Prêt à signer']], w: 6 },
]

const YN: Array<[string, string]> = [['YES', 'Oui'], ['NO', 'Non']]
export const KYC: F[] = [
  { k: 'k1', l: 'Le client', t: 'title' },
  { k: 'taxCountry', l: 'Pays de résidence fiscale', w: 6 },
  { k: 'sector', l: 'Secteur d’activité', w: 6 },
  { k: 'abroadActivity', l: 'Activité hors de France', t: 'yesno', o: YN, w: 6 },
  { k: 'pep', l: 'Personne politiquement exposée', t: 'yesno', o: YN, w: 6, hint: 'Exerce ou a exercé depuis moins d’un an une haute fonction publique, ou proche d’une telle personne.' },
  { k: 'k2', l: 'L’opération', t: 'title' },
  { k: 'unusual', l: 'Conditions inhabituelles', t: 'yesno', o: YN, w: 6, hint: 'Prix très éloigné du marché, paiement comptant sans explication, montage complexe.' },
  { k: 'staffLink', l: 'Lien avec un collaborateur de l’agence', t: 'yesno', o: YN, w: 6 },
  { k: 'acquired', l: 'Origine du bien ou des fonds', t: 'pick', o: ['Achat', 'Succession', 'Donation', 'Construction', 'Épargne et prêt', 'Vente d’un autre bien', 'Autre'], w: 6 },
  { k: 'titleProvided', l: 'Titre ou justificatif fourni', t: 'yesno', o: YN, w: 6 },
  { k: 'k3', l: 'Les fonds', t: 'title' },
  { k: 'fundsPurpose', l: 'À quoi serviront-ils', w: 4 },
  { k: 'fundsRecipient', l: 'Qui les reçoit', w: 4 },
  { k: 'fundsCountry', l: 'Dans quel pays', w: 4 },
  { k: 'k4', l: 'Déclaration sur l’honneur', t: 'title' },
  { k: 'madeAt', l: 'Fait à', w: 6 },
]

export const NOTARY = (p: string, l: string): F[] => [
  { k: `${p}T`, l, t: 'title' },
  { k: `${p}.name`, l: 'Nom', w: 4 },
  { k: `${p}.office`, l: 'Étude', w: 4 },
  { k: `${p}.phone`, l: 'Téléphone', t: 'tel', w: 4 },
  { k: `${p}.email`, l: 'Email', t: 'email', w: 6 },
  { k: `${p}.address`, l: 'Adresse', w: 6 },
]

export const AGENCY: F[] = [
  { k: 'name', l: 'Nom de l’agence', w: 6 },
  { k: 'phone', l: 'Téléphone', t: 'tel', w: 3 },
  { k: 'email', l: 'Email', t: 'email', w: 3 },
  { k: 'address', l: 'Adresse', w: 12 },
  { k: 'siren', l: 'SIREN', w: 3 },
  { k: 'rcs', l: 'Ville du RCS', w: 3 },
  { k: 'cardNumber', l: 'Carte professionnelle', w: 3 },
  { k: 'cardIssuer', l: 'Délivrée par', w: 3 },
  { k: 'guarantee', l: 'Garantie financière', w: 6, hint: 'Garant et montant' },
  { k: 'insurance', l: 'Assurance responsabilité civile', w: 6 },
  { k: 'site', l: 'Site de l’agence', w: 6 },
  { k: 'scaleUrl', l: 'Adresse du barème en ligne', w: 6 },
  { k: 'modelsReviewed', l: 'Nos modèles de mandat et de compromis ont été relus par un professionnel du droit (retire la mention « à faire relire »)', t: 'tick' },
]
