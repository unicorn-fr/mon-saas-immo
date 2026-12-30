import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BASE, PHOTO, PHOTO2, SHOTS, api, fromLog, hands, launch, logSize, wait, watch } from '../lib.mjs'

/** Une vente entière, bouton par bouton : ouverture sans mot de passe, estimation, mandat, annonce, visite, offre, compromis, acte. */
test('une vente de l’estimation à l’acte', async () => {
  const browser = await launch()
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR', permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  ctx.on('page', (p) => p !== page && setTimeout(() => p.close().catch(() => {}), 400))
  const errors = []
  // Le marché dépend d'un service public extérieur : son absence n'est pas un défaut de Bailio.
  watch(page, errors, { allow: ['/market', '/geo/', '/tiles/', 'Failed to load resource'] })
  const h = hands(page)
  try {
    await parcours()
  } catch (e) {
    await page.screenshot({ path: `${SHOTS}vente.png` })
    throw new Error(`${e.message}\n${page.url()}\n${errors.join('\n')}`, { cause: e })
  } finally {
    await browser.close()
  }

  async function parcours() {
  // Entrée sans mot de passe
  await page.goto(BASE)
  await page.getByRole('button', { name: 'Ouvrir mon espace' }).click()
  await page.waitForURL('**/agence')
  const token = await page.evaluate(() => localStorage.getItem('bailio.session'))

  // Agence, barème, profil
  await h.go('/agence/reglages?onglet=agence')
  await h.fill('Nom de l’agence', 'Agence du Quai')
  await h.fill('Carte professionnelle', 'CPI 3402 2026 000 000 001')
  await h.fill('Adresse', '1 quai des Tests, 34300 Agde')
  await h.saved()
  await h.go('/agence/reglages?onglet=bareme')
  await h.click('Ajouter une tranche')
  await h.fill('Pourcentage TTC', '5')
  await h.click('Enregistrer')
  await h.toast('Barème enregistré.')
  await h.go('/agence/reglages')
  await h.fill('Nom', 'Camille Essai')
  await h.click('Enregistrer')
  await h.toast('Profil enregistré.')

  // Email ajouté : le lien confirme l'adresse et garde l'espace
  const email = `agence+${Date.now()}@example.fr`
  await h.fill('Email', email)
  let from = logSize()
  await h.click('Recevoir le lien de confirmation')
  const [m] = await fromLog(/(\/connexion\/lien\?jeton=[^\s)&]+)/g, from)
  await page.goto(BASE + m[1])
  await page.waitForURL('**/agence')
  await h.go('/agence/reglages')
  await page.getByText(email).first().waitFor()

  // Nouvelle vente avec un vendeur créé sur place
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByRole('button', { name: 'Une vente' }).click()
  await h.click('Nouveau client')
  await h.pick('Civilité', 'Madame')
  await h.fill('Prénom', 'Véra')
  await h.fill('Nom', 'Vendeuse')
  await h.fill('Email', 'vera.vendeuse@example.fr')
  await h.fill('Téléphone', '06 00 00 00 01')
  await h.click('Créer la fiche')
  await page.getByText('Véra Vendeuse').first().waitFor()
  await h.click('Créer le dossier')
  await page.waitForURL('**/bien')
  const id = page.url().split('/ventes/')[1].split('/')[0]
  const deal = () => api(`/agence/deals/${id}`, { token: tok })
  const tok = await page.evaluate(() => localStorage.getItem('bailio.session'))
  assert.ok(token && tok)
  const at = (p) => h.go(`/agence/ventes/${id}/${p}`)

  // Le bien : l'adresse choisie dans la liste officielle, ou posée directement si elle ne répond pas
  await page.getByLabel('Adresse du bien').fill('12 rue de la République 34300 Agde')
  const first = page.getByRole('option').first()
  if (await first.waitFor({ timeout: 6000 }).then(() => true, () => false)) await first.click()
  else {
    const lots = (await deal()).data.lots
    lots[0].address = { label: '12 rue de la République, 34300 Agde', postalCode: '34300', city: 'Agde' }
    await api(`/agence/deals/${id}/section/lots`, { method: 'PUT', token: tok, body: { value: lots } })
  }
  await wait(1500)
  await at('bien?onglet=details')
  for (const [l, v] of [['Surface habitable', '52'], ['Pièces', '3'], ['Chambres', '2'], ['Étage', '2'], ['Année de construction', '1985'], ['Dépenses mini', '780'], ['Dépenses maxi', '1090'], ['Prix de', '2023']]) await h.fill(l, v)
  await h.pick('Classe DPE', 'C')
  await h.pick('Classe GES', 'B')
  await h.saved()
  await at('bien?onglet=pieces')
  await h.click('+ Séjour')
  await h.fill('Surface', '22')
  await h.click('+ Balcon')
  await h.saved()
  await at('bien?onglet=visite')
  await h.fill('Accès, clés, code, chien, horaires', 'Clés à l’agence')
  await h.saved()
  await at('bien')
  await h.click('Ajouter un lot')
  await h.saved()
  await h.click('Retirer ce lot')
  await wait(1500)

  // Photos : ajout, ordre, suppression
  await at('photos')
  await h.upload('Ajouter des photos', [PHOTO, PHOTO2, PHOTO])
  await h.click('Mettre la photo 2 en principale')
  await h.click('Reculer la photo 1')
  await h.click('Supprimer la photo 3')
  await h.click('Supprimer')
  await page.getByRole('heading', { name: 'Photos (2)' }).waitFor()

  // Vendeur, conformité, projet
  await at('vendeur')
  await h.fill('Date de naissance', '1961-04-12')
  await h.saved()
  await at('vendeur?onglet=conformite')
  await h.fill('Pays de résidence fiscale', 'France')
  await h.fill('Secteur d’activité', 'Retraite')
  for (const g of ['Activité hors de France', 'Personne politiquement exposée', 'Conditions inhabituelles', 'Lien avec un collaborateur de l’agence']) await page.getByRole('group', { name: g }).getByRole('button', { name: 'Non' }).click()
  await page.getByRole('group', { name: 'Titre ou justificatif fourni' }).getByRole('button', { name: 'Oui' }).click()
  await h.pick('Origine du bien ou des fonds', 'Achat')
  for (const [l, v] of [['À quoi serviront-ils', 'Un autre achat'], ['Qui les reçoit', 'Le vendeur'], ['Dans quel pays', 'France'], ['Fait à', 'Agde']]) await h.fill(l, v)
  await h.sign()
  await h.click('Valider le questionnaire')
  await h.toast('Questionnaire validé.')
  await h.pdf('Ouvrir le PDF')
  await at('profil-vendeur')

  // Estimation
  await at('estimation')
  const search = page.getByRole('main').getByRole('button', { name: /ventes/i }).first()
  await search.click()
  await wait(1500)
  await at('estimation?onglet=ventes')
  await h.fill('Adresse', '3 rue du Port')
  await h.fill('Surface', '50')
  await h.fill('Prix', '190000')
  await h.click('Ajouter')
  await h.saved()
  await at('estimation')
  await h.fill('Prix conseillé', '195000')
  await h.fill('Pourquoi ce prix', 'Balcon et vue.')
  await h.saved()
  await h.pdf('Avis de valeur')
  await h.click('Envoyer au vendeur')
  from = logSize()
  await h.click('Envoyer')
  await h.click('Oui, envoyer')
  await h.toast('Email envoyé.')
  await fromLog(/vera\.vendeuse@example\.fr/g, from)

  // Mandat
  await at('estimation')
  await h.click('Préparer le mandat')
  await h.click(/Barème/, { exact: false })
  await h.click('Exclusif')
  await h.fill('Durée', '3')
  await h.fill('Fait à', 'Agde')
  await h.pdf('Préparer le mandat')
  await page.getByRole('heading', { name: 'Mandat n° 1' }).waitFor()
  await h.click('Le mandat est signé')
  await h.click('Enregistrer la signature')
  await h.toast('Mandat signé. Le bien est disponible.')
  assert.equal((await deal()).status, 'AVAILABLE')
  await h.click('Changer le prix par avenant')
  await h.fill('Nouveau prix', '190000')
  await h.pdf('Enregistrer l’avenant')
  assert.equal((await deal()).priceCents, 19_000_000)

  // Diagnostics et prestations
  await at('diagnostics')
  await h.click('Tout noter comme commandé')
  await h.saved()
  await at('prestations')
  await h.click('+ Photographe')
  await h.fill('Coût', '150')
  await h.saved()

  // Annonce
  await at('annonce')
  await h.click('Proposer un texte d’après la fiche')
  await h.toast('Texte proposé.')
  await h.saved()
  await at('annonce?onglet=photos')
  await h.click('Toutes, dans l’ordre du dossier')
  await h.saved()
  await at('annonce?onglet=portails')
  await h.click('Copier l’annonce')
  await h.toast('Annonce copiée')
  await h.click('Noter en ligne')
  await h.saved()
  const before = (await deal()).legal.missing
  if (before.length) {
    // Copropriété demandée par la loi : renseignée ici.
    await at('bien?onglet=details')
    await page.getByRole('group', { name: 'Copropriété' }).getByRole('button', { name: 'Non' }).click()
    await h.saved()
    await at('annonce')
  }
  assert.deepEqual((await deal()).legal.missing, [])
  await h.click('Mettre en ligne')
  await h.toast('Annonce en ligne.')
  const adUrl = (await deal()).adUrl

  // L'annonce vue par un acquéreur, qui demande une visite
  const pub = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' })).newPage()
  // Une annonce retirée répond « introuvable » : c'est vérifié plus bas.
  watch(pub, errors, { allow: ['/api/annonce/', 'Failed to load resource'] })
  const p = hands(pub)
  await pub.goto(BASE + new URL(adUrl).pathname)
  await pub.getByRole('heading', { name: 'Visiter ce bien' }).waitFor()
  await p.fill('Votre nom', 'Aline Acquéreuse')
  await p.fill('Email', 'aline.acquereuse@example.fr')
  from = logSize()
  await p.click('Envoyer ma demande')
  await pub.getByText('Message envoyé').first().waitFor()
  await fromLog(new RegExp(email.replace('+', '\\+'), 'g'), from)

  // Le prospect devient client, avec sa recherche
  await h.go('/agence/prospects')
  await page.getByText('Aline Acquéreuse').first().click()
  await page.waitForURL('**/prospects/*')
  await h.click('Appel : a répondu')
  await h.toast('Noté.')
  await h.click(/client/i, { exact: false })
  await page.waitForURL('**/clients/*')
  await h.click('Nouvelle recherche')
  await h.fill('Budget maximum', '210000').catch(() => h.fill('Budget', '210000'))
  await h.click('Enregistrer')
  await page.getByText('Active', { exact: true }).waitFor()
  await at('acquereurs')
  await page.getByRole('link', { name: 'Aline Acquéreuse' }).waitFor()
  await h.click('Proposer à 1', { exact: false })
  await h.click('Envoyer')
  await h.click('Oui, envoyer')
  await h.toast('Email envoyé.')

  // Visite : planifiée, bon signé, retour noté
  await at('acquereurs')
  await h.click('Planifier une visite')
  await h.click('Planifier')
  await h.toast('Ajouté à votre agenda.')
  await at('visites')
  await h.click('Déplacer')
  await h.fill('Heure', '11:00')
  await h.click('Déplacer')
  await h.toast('Rendez-vous déplacé.')
  await h.click('Faire signer')
  await h.sign()
  await h.click(/bon|signature/i, { exact: false })
  await page.getByText('Bon signé').first().waitFor()
  await h.pdf('Bon de visite')
  await h.click('Noter le retour')
  await h.click('Intéressé')
  await h.fill('Ce qu’il faut retenir', 'Aime la vue.')
  await h.click('Enregistrer')
  await page.getByRole('heading', { name: 'Faites (1)' }).waitFor()

  // Compte rendu au vendeur
  await at('compte-rendu')
  await h.fill('Votre mot, ajouté au compte rendu', 'Une visite très positive.')
  from = logSize()
  await h.click('Envoyer')
  await h.click('Oui, envoyer')
  await h.toast('Compte rendu envoyé.')
  await fromLog(/Une visite très positive/g, from)

  // Offre refusée puis offre acceptée
  await at('offres')
  for (const [amount, answer] of [['170000', 'Refusée'], ['186000', 'Acceptée']]) {
    await h.click('Noter une offre')
    await h.fill('Chercher', 'Aline').catch(() => h.dialog().getByRole('textbox').first().fill('Aline'))
    await h.dialog().getByRole('button', { name: /Aline Acquéreuse/ }).click()
    await h.fill('Montant', amount)
    await h.fill('Prêt demandé', '150000')
    await h.click('Enregistrer l’offre')
    await h.toast('Offre enregistrée.')
    await h.click(answer)
    await h.click('Confirmer')
    await h.toast('Offre mise à jour.')
    await wait(500)
  }
  await h.pdf('Lettre d’offre')
  assert.equal((await deal()).status, 'OFFER')
  await pub.reload()
  await pub.getByText('Cette annonce n’est plus en ligne.').waitFor()

  // Compromis, notification, conditions, séquestre
  await h.click('Préparer le compromis')
  await h.click('Préparer le compromis')
  await h.toast('Compromis préparé.')
  await h.fill('Acte prévu au plus tard le', '2027-05-30')
  await h.fill('Origine de propriété', 'Achat du 4 mai 2001')
  await h.saved()
  await h.pdf('Ouvrir le compromis')
  await at('sequestre')
  await h.click(/5 %/, { exact: false })
  await h.fill('Versé à', 'Le notaire')
  await h.saved()
  await at('conditions')
  await h.click('+ Droit de préemption')
  await h.saved()
  await at('compromis')
  await h.click('Le compromis est signé')
  await h.click('Enregistrer la signature')
  await h.toast('Compromis signé.')
  await h.click('Le recommandé est présenté')
  await h.click('Calculer le délai')
  await h.toast('Délai de rétractation calculé.')
  await h.click('Suivre les conditions')
  await page.getByRole('main').getByRole('button', { name: 'Levée aujourd’hui' }).first().waitFor()
  while (await page.getByRole('main').getByRole('button', { name: 'Levée aujourd’hui' }).count()) {
    await h.click('Levée aujourd’hui')
    await wait(200)
  }
  await h.click('Passer à l’acte')

  // Acte, honoraires, répartition
  await h.pdf('Fiche de liaison notaire')
  await h.click('L’acte est signé')
  await h.click('Enregistrer')
  await h.toast('Bien vendu.')
  await h.pdf('Note d’honoraires')
  assert.equal((await deal()).status, 'SOLD')
  await h.click('Modifier la répartition')
  await h.fill('Part', '60')
  await h.fill('Part', '40', { nth: 1 })
  await h.click('Enregistrer')
  await h.toast('Répartition enregistrée.')

  // Résumé, documents, statistiques, registre
  await at('documents')
  await h.upload('Ajouter un document', PHOTO)
  for (const n of [0, 2]) await h.pdf('Ouvrir', { within: page.locator('section', { hasText: 'Documents préparés par Bailio' }).last().locator('li').nth(n) })
  await h.go('/agence/statistiques')
  await page.getByText('Camille Essai').first().waitFor()

  assert.deepEqual(errors, [])
  }
})
