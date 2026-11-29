window.SPEC = {
  name: 'occupation', look: 'soleil', duration: 16.8, end: 12.0, guideAt: 13.2,
  source: 'Sources : impots.gouv.fr (déclaration d’occupation) · CGI, art. 1418 et 1770 terdecies',
  scenes: [
    { kind: 'clip', at: 0, clip: 7710747, from: 2, top: 'Nouveau locataire ? *Une déclaration* aux impôts', bottom: { t: 'Vous l’aviez oubliée ?', at: 1.5 } },
    { kind: 'obj', at: 3.1, model: 'house', bg: 'night', title: 'Espace *Biens immobiliers*', items: [{ t: 'qui occupe le logement', at: 6.4 }, { t: 'à chaque changement', at: 8.2 }] },
    { kind: 'obj', at: 9.4, model: 'coin', bg: 'linen', title: 'Un oubli', big: { t: '150 €', at: 10.5 }, items: [{ t: 'par logement', at: 11.3 }] },
  ],
}
