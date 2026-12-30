/**
 * Design system Bailio, direction « Le fil de la vente » (décembre 2026) : le logiciel des agents immobiliers.
 * Fond gris-vert très clair, feuilles blanches, sapin pour les aplats et la navigation, cuivre pour l'action principale
 * et le fil qui relie l'estimation à l'acte. Titres en Bricolage Grotesque, texte et chiffres en Inter.
 * Toute couleur passe par BAI (recopiée en variables CSS `--nom` par main.tsx) : aucune valeur en dur ailleurs.
 */
export const BAI = {
  // Fonds
  bg: '#f4f6f3',
  surface: '#ffffff',
  sky: '#e9eee9',
  night: '#17392f', // sapin : barre du haut, bandes, pied de page
  nightLine: '#2f5347',
  nightActive: '#285044',
  nightSoft: '#3d6557',
  // Texte
  ink: '#16211d',
  inkMid: '#33413b',
  inkSoft: '#56645d', // 5,8:1 sur le fond
  onDark: '#f4f6f3',
  onDarkMuted: '#b3c6bd',
  onDarkNav: '#dde8e2',
  // Bordures
  border: '#dce3dd',
  borderStrong: '#74837b', // bord des champs : 3,7:1 sur le fond
  divider: '#e6ebe6',
  dividerSoft: '#eff3ef',
  // Liens et sélection : sapin clair
  owner: '#1f5d4b',
  ownerHover: '#174638',
  ownerLight: '#e1ece6',
  ownerTint: '#eef4f0',
  ownerBorder: '#a9c6b9',
  // Action principale : cuivre, texte blanc (5,3:1)
  cta: '#a5512a',
  ctaHover: '#87401f',
  ctaInk: '#ffffff',
  ctaShadow: '0 10px 24px -12px rgba(135, 64, 31, 0.6)',
  cardShadow: '0 1px 2px rgba(22, 33, 29, 0.05), 0 18px 40px -30px rgba(22, 33, 29, 0.35)',
  // Cuivre : clair sur fond sombre seulement ; sur fond clair, `accentInk`
  accent: '#eda679',
  accentInk: '#8a4220',
  accentDark: '#6d3318',
  accentLight: '#f8e8dd',
  accentSoft: '#eccbb5',
  // Fait, signé, encaissé
  green: '#2c6a45',
  greenLight: '#e0efe4',
  // Erreur : le rouge ne sert qu'aux erreurs
  error: '#b4232b',
  errorLight: '#fbebeb',
  errorTint: '#f8dedf',
  overlay: 'rgba(16, 30, 25, 0.55)',
  // Étiquettes énergie (DPE), couleurs du ministère assombries pour rester lisibles avec leur lettre
  dpeA: '#0a7f49', dpeB: '#3f7d1f', dpeC: '#5f7a12', dpeD: '#8a6a00', dpeE: '#a85a00', dpeF: '#b8461b', dpeG: '#b0222a',
  fontDisplay: "'Bricolage Grotesque Variable', 'Inter Variable', system-ui, sans-serif",
  fontBody: "'Inter Variable', system-ui, -apple-system, 'Segoe UI', sans-serif",
  radius: 14,
  radiusField: 9,
  radiusBtn: 9,
  bpMd: 768,
  bpLg: 1024,
} as const
