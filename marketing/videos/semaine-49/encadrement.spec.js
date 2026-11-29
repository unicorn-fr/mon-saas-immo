window.SPEC = {
  name: 'encadrement', look: 'journal', duration: 22.8, end: 18.3, guideAt: 19.5,
  source: 'Source : Légifrance, loi n° 2026-1072 du 21 novembre 2026 (JO du 22 novembre 2026)',
  scenes: [
    { kind: 'clip', at: 0, clip: 7688636, from: 0.5, top: 'L’encadrement des loyers devait *s’arrêter* le 24 novembre…', bottom: { t: 'Il continue.', at: 3.2 } },
    { kind: 'obj', at: 4.0, model: 'calendar', arg: '2028', bg: 'night', kicker: 'Loi du 21 novembre 2026', title: 'Prolongé jusqu’au *24 novembre 2028*' },
    { kind: 'obj', at: 7.9, model: 'house', title: 'Dans les *mêmes villes*', items: [{ t: 'Paris · Lyon · Lille', at: 9.3 }, { t: 'Bordeaux · Montpellier · Grenoble', at: 10.9 }, { t: 'Pays basque et communes voisines', at: 12.8 }] },
    { kind: 'obj', at: 14.8, model: 'doc', arg: 'BAIL', bg: 'sun', title: 'Toujours sous le loyer de *référence majoré*' },
  ],
}
