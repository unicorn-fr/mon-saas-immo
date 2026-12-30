/** Adresse de contact affichée sur le site (mentions légales, confidentialité, contact). */
export const CONTACT_EMAIL = 'contact@bailio.fr'

/** Profil public du fondateur et éditeur du site. */
export const FOUNDER_LINKEDIN = 'https://www.linkedin.com/in/enzo-mercier/'

/**
 * Coordonnées de l'éditeur exigées par la loi n° 2004-575 du 21 juin 2004 (LCEN), art. 6-III : pour une
 * personne physique, domicile et téléphone ; pour une société, dénomination, siège, capital et immatriculation.
 * Affichées dans les mentions légales dès qu'elles sont renseignées.
 */
export const EDITOR: { address: string | null; phone: string | null; company: string | null; registration: string | null; vat: string | null } = {
  address: null,
  phone: '09 52 14 05 90',
  company: null,
  registration: null,
  vat: null,
}
