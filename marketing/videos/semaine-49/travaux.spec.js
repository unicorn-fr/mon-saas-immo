window.SPEC = {
  name: 'travaux', look: 'journal', duration: 19.8, end: 15.1, guideAt: 16.3,
  source: 'Source : service-public.fr, fiche F1857 · loi du 6 juillet 1989, art. 7 e',
  scenes: [
    { kind: 'obj', at: 0, model: 'house', lead: 0, kicker: 'Logement loué', title: 'Des *travaux* à faire ?' },
    { kind: 'obj', at: 1.5, model: 'key', bg: 'night', title: 'Le locataire doit vous *laisser entrer*', items: [{ t: 'prévenez-le avant', at: 4.0 }, { t: 'quoi · quand · combien de temps', at: 5.1 }] },
    { kind: 'obj', at: 7.5, model: 'calendar', arg: 'S·D', bg: 'sun', title: 'Pas obligé d’ouvrir', items: [{ t: 'samedi · dimanche · jours fériés', at: 8.9 }] },
    { kind: 'clip', at: 11.1, clip: 6974189, from: 3, top: 'Vos travaux durent *plus de 21 jours*…', bottom: { t: 'Baisse de loyer due', at: 14.1 } },
  ],
}
