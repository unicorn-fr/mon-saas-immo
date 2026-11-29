window.SPEC = {
  name: 'visites', look: 'nuit', duration: 16.4, end: 11.0, guideAt: 12.3,
  source: 'Source : service-public.fr, fiche F1857',
  scenes: [
    { kind: 'clip', at: 0, clip: 7579472, from: 1, top: 'Votre locataire part : *faire visiter*, c’est quand ?' },
    { kind: 'obj', at: 2.7, model: 'doc', arg: 'BAIL', bg: 'linen', title: 'Seulement si *le bail le prévoit*', items: [{ t: 'jours et heures : ensemble', at: 4.5 }] },
    { kind: 'obj', at: 6.5, model: 'clock', bg: 'sun', title: 'Jamais', items: [{ t: 'le dimanche', at: 7.3 }, { t: 'un jour férié', at: 8.2 }], big: { t: '2 h max / jour', at: 9.7 } },
  ],
}
