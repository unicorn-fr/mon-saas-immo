window.SPEC = {
  name: 'detecteur', look: 'soleil', duration: 19.2, end: 14.5, guideAt: 15.6,
  source: 'Source : service-public.fr, fiche F19950',
  scenes: [
    { kind: 'obj', at: 0, model: 'detector', lead: 0, kicker: 'Détecteur de fumée', title: 'C’est à qui *de l’acheter* ?' },
    { kind: 'obj', at: 2.4, model: 'house', bg: 'night', title: 'Au *propriétaire*', items: [{ t: 'il l’installe', at: 3.7 }, { t: 'au moins 1 par logement', at: 4.3 }, { t: 'il le vérifie à l’état des lieux', at: 5.8 }] },
    { kind: 'clip', at: 7.5, clip: 8555709, from: 1, top: 'Et ensuite, *qui s’en occupe* ?', bottom: { t: 'Le locataire : entretien et remplacement', at: 8.3 } },
    { kind: 'obj', at: 10.6, model: 'key', bg: 'linen', title: 'Sauf en *meublé*', items: [{ t: 'tout pour le propriétaire', at: 12.3 }, { t: 'même l’entretien', at: 13.6 }] },
  ],
}
