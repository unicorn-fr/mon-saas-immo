import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHOTS, api, hands, launch, openSpace, signedInContext, watch } from '../lib.mjs'

/** Ce qui arrive à côté d'une vente qui se passe bien : sans suite, reprise, compromis annulé, prêt, plus-value, courriers. */
test('les actions à côté du parcours principal', async () => {
  const { token } = await openSpace(true)
  const browser = await launch()
  const ctx = await signedInContext(browser, token, { width: 1366, height: 900 })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  ctx.on('page', (p) => p !== page && setTimeout(() => p.close().catch(() => {}), 400))
  const errors = []
  watch(page, errors, { allow: ['/market', '/geo/', '/tiles/'] })
  const h = hands(page)
  const deals = await api('/agence/deals', { token })
  const by = (ref) => deals.find((d) => d.ref === ref).id
  const status = async (ref) => (await api(`/agence/deals/${by(ref)}`, { token })).status
  const header = (name) => page.getByRole('button', { name, exact: true }).first().click()
  try {
    // Prospect : ajouté, classé, repris, devenu client
    await h.go('/agence/prospects')
    await header('Ajouter')
    await page.getByRole('button', { name: 'Un prospect' }).click()
    await h.fill('Prénom et nom', 'Nour Hypothèse')
    await h.fill('Email', 'nour.hypothese@example.fr')
    await h.click('Ajouter')
    await page.getByRole('heading', { name: 'Nour Hypothèse' }).waitFor()
    await h.click('Classer sans suite')
    await h.fill('Raison (facultatif)', 'Projet reporté')
    await h.click('Classer')
    await h.click('Reprendre')
    await h.click('En faire un client')
    await page.waitForURL('**/agence/clients/**')
    const client = page.url().split('/clients/')[1].split('?')[0]

    // Demande de prêt, puis suppression
    await h.go(`/agence/clients/${client}?onglet=pret`)
    await h.click('Nouvelle demande')
    await h.fill('Montant', '150000')
    await h.fill('Taux', '3,5')
    await h.click('Enregistrer')
    await page.getByText('150 000 € sur 20 ans').waitFor()

    // Vente classée, puis rouverte
    await h.go(`/agence/ventes/${by('00002')}/resume`)
    await h.click('Classer sans suite')
    await h.dialog().getByLabel('Raison').selectOption({ index: 1 })
    await h.click('Classer')
    await page.getByText('Dossier classé sans suite', { exact: true }).waitFor()
    assert.equal(await status('00002'), 'CLOSED')
    await h.click('Rouvrir le dossier')
    await h.toast('Dossier rouvert.')

    // Raccourcis : plus-value (calcul puis PDF), courrier aux voisins, prêt, registre
    await h.go(`/agence/ventes/${by('00003')}/resume`)
    await header('Raccourcis')
    await h.click('Plus-value')
    await h.fill('Prix d’achat', '80000')
    await h.click('Calculer')
    await page.getByText(/Impôt estimé/).waitFor()
    await h.pdf('Ouvrir le PDF')
    await page.keyboard.press('Escape')
    await h.click('Courrier aux voisins')
    assert.doesNotMatch(await h.dialog().getByLabel('Lettre').inputValue(), /^Vous,/m, 'la lettre est signée par l’agence')
    await h.pdf('Ouvrir le courrier')
    if ((await page.getByRole('dialog').count()) > 1) await page.keyboard.press('Escape')
    await h.click('Calculer un prêt')
    await h.fill('Taux annuel', '3,5')
    await page.getByText(/€ par mois, hors assurance/).waitFor()
    await page.keyboard.press('Escape')
    await h.pdf('Registre des mandats')
    await page.keyboard.press('Escape')

    // Compromis annulé : le bien redevient disponible
    await h.go(`/agence/ventes/${by('00003')}/compromis`)
    await h.click('Annuler ce compromis')
    await h.fill('Raison', 'Prêt refusé')
    await h.click('Annuler le compromis')
    await h.toast(/Compromis annulé/)
    assert.equal(await status('00003'), 'AVAILABLE')
    assert.deepEqual(errors, [])
  } catch (e) {
    await page.screenshot({ path: `${SHOTS}a-cote.png` })
    throw new Error(`${e.message}\n${page.url()}\n${errors.join('\n')}`, { cause: e })
  } finally {
    await browser.close()
  }
})
