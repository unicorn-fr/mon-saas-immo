window.SPEC = {
  name: 'yt', format: 'paysage', look: 'nuit', duration: 74, end: 67.8, guideAt: 69.8,
  source: 'Sources : Légifrance, loi n° 2026-1072 du 21 novembre 2026 ; ANIL, analyse juridique n° 2026-12',
  scenes: [
    { kind: 'clip', at: 0, clip: 8627749, from: 0.5, top: 'L’encadrement des loyers devait s’arrêter…', bottom: { t: 'Une loi l’a prolongé', at: 3.9 } },
    { kind: 'obj', at: 5.3, model: 'house', bg: 'linen', title: 'Ce qui change *pour vous*', items: [{ t: '5 points', at: 6.3 }] },
    { kind: 'obj', at: 7.4, model: 'calendar', arg: '2028', kicker: 'Point n° 1', title: 'Jusqu’au *24 novembre 2028*', items: [{ t: 'Paris · Plaine Commune · Est Ensemble', at: 16.9 }, { t: 'Lille · Lyon · Villeurbanne · Montpellier', at: 19.5 }, { t: 'Bordeaux · Pays basque · Grenoble', at: 22.2 }] },
    { kind: 'obj', at: 25.2, model: 'doc', arg: 'BAIL', bg: 'sun', title: 'Loyer de base ≤ loyer de *référence majoré*' },
    { kind: 'obj', at: 29.2, model: 'key', bg: 'linen', kicker: 'Point n° 2', title: 'Une commune peut *demander à sortir*', items: [{ t: 'sur tout ou partie de son territoire', at: 32.5 }, { t: 'en attendant : la règle s’applique', at: 34.7 }] },
    { kind: 'clip', at: 36.5, clip: 6964257, from: 2, top: 'Point n° 3 : *le complément de loyer*', bottom: { t: '3 mois → 1 an pour le contester', at: 41.5 } },
    { kind: 'obj', at: 48.1, model: 'stack', kicker: 'Point n° 4', title: 'La *baisse* du loyer', items: [{ t: 'loyer au-dessus du plafond', at: 50.5 }, { t: '1 an pour agir', at: 54.4 }] },
    { kind: 'obj', at: 57.4, model: 'gavel', bg: 'sun', kicker: 'Point n° 5', title: 'Les *amendes*', items: [{ t: 'versées à la commune ou à l’intercommunalité', at: 59.5 }] },
    { kind: 'obj', at: 62.6, model: 'badge', bg: 'linen', title: 'Sur *Bailio*', items: [{ t: 'loyer de référence vérifié avant la signature', at: 63.7 }, { t: 'écrit dans le bail', at: 66.5 }] },
  ],
}
