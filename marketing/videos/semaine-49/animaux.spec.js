window.SPEC = {
  name: 'animaux', look: 'soleil', duration: 20.9, end: 16.1, guideAt: 17.3,
  source: 'Source : service-public.fr, fiche F2693',
  scenes: [
    { kind: 'clip', at: 0, clip: 6657887, from: 1, top: 'Un *chat* dans votre location ?', bottom: { t: 'Vous ne pouvez pas l’interdire', at: 1.7 } },
    { kind: 'obj', at: 3.2, model: 'paw', bg: 'night', title: 'Le locataire peut avoir *des animaux*', items: [{ t: 'résidence principale, vide ou meublé', at: 4.4 }, { t: 'si les voisins restent tranquilles', at: 8.8 }] },
    { kind: 'obj', at: 10.6, model: 'doc', arg: 'BAIL', bg: 'linen', title: 'Il répond *des dégâts*' },
    { kind: 'obj', at: 11.9, model: 'ban', title: 'Seule exception', items: [{ t: 'chien d’attaque de 1re catégorie', at: 13.0 }, { t: 'si le bail l’interdit', at: 14.8 }] },
  ],
}
