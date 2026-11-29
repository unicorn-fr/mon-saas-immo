window.SPEC = {
  name: 'complement', look: 'journal', duration: 18.2, end: 13.5, guideAt: 14.6,
  source: 'Source : Légifrance, loi n° 2026-1072 du 21 novembre 2026, art. 1er',
  scenes: [
    { kind: 'obj', at: 0, model: 'stack', lead: 0, kicker: 'Zone encadrée', title: 'Un *complément de loyer* ?' },
    { kind: 'clip', at: 1.8, clip: 6964257, from: 2, top: 'La règle *vient de changer*', bottom: { t: 'Avant : 3 mois pour contester', at: 3.5 } },
    { kind: 'obj', at: 6.3, model: 'calendar', arg: '1 an', bg: 'sun', title: 'Depuis la loi du 21 novembre', big: { t: '1 an', at: 8.3 }, items: [{ t: 'à partir de la signature du bail', at: 9.0 }] },
    { kind: 'obj', at: 10.7, model: 'doc', arg: 'BAIL', bg: 'night', title: 'Un complément *bien justifié* dans le bail' },
  ],
}
