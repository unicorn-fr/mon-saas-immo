import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BASE, api, fromLog, hands, launch, logSize, newAccount, openSpace, signedInContext, wait, watch } from '../lib.mjs'

test('pages publiques, anciens liens et contact', async () => {
  const browser = await launch()
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  watch(page, errors, { allow: ['/annonce/inconnue', 'Failed to load resource'] })
  const h = hands(page)
  for (const [path, title] of [['/', 'Toute la vente, sur un fil.'], ['/connexion', 'Retrouver mon espace'], ['/contact', 'Contact'], ['/mentions-legales', /Mentions/], ['/conditions', /Conditions/], ['/confidentialite', /Confidentialité|données/i], ['/cookies', /Cookies/i], ['/securite', /Sécurité/i], ['/accessibilite', /Accessibilité/i], ['/locataire/abc', 'Ce service n’est plus en ligne.'], ['/guides', 'Ce service n’est plus en ligne.'], ['/signer/abc', 'Ce service n’est plus en ligne.'], ['/annonce/inconnue', 'Cette annonce n’est plus en ligne.'], ['/nulle-part', 'Page introuvable.']]) {
    await page.goto(BASE + path)
    await page.getByRole('heading', { level: 1, name: title }).waitFor({ timeout: 10000 }).catch(() => assert.fail(`${path} : titre attendu ${title}`))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} déborde`)
  }
  // Anciennes adresses du site des propriétaires : retour à l'accueil
  for (const path of ['/tarifs', '/espace/logements', '/inscription']) {
    await page.goto(BASE + path)
    await page.waitForURL(BASE + '/', { timeout: 10000 }).catch(() => assert.fail(`${path} ne revient pas à l'accueil`))
  }
  await page.goto(BASE + '/contact')
  await h.click('Équiper mon agence')
  await h.fill('Votre téléphone ou votre email', '06 12 34 56 78')
  const from = logSize()
  await h.main.locator('button[type=submit]').click()
  await page.getByRole('heading', { name: 'C’est noté.' }).waitFor()
  await fromLog(/06 ?12 ?34 ?56 ?78/g, from)
  assert.deepEqual(errors, [])
  await browser.close()
})

test('ancien compte : connexion par lien, documents, export et suppression', async () => {
  const { token, email } = await newAccount()
  const browser = await launch()
  const ctx = await signedInContext(browser, token)
  const page = await ctx.newPage()
  const h = hands(page)
  await h.go('/compte')
  let from = logSize()
  await h.click('Télécharger mes données')
  let [m] = await fromLog(/\b(\d{6})\b/g, from)
  await page.getByRole('dialog').getByRole('textbox').fill(m[1])
  const [file] = await Promise.all([page.waitForEvent('download'), h.click('Télécharger')])
  assert.equal(file.suggestedFilename(), 'bailio-export.json')
  await wait(500)
  from = logSize()
  await h.click('Supprimer mon compte')
  ;[m] = await fromLog(/\b(\d{6})\b/g, from)
  await page.getByRole('dialog').getByRole('textbox').fill(m[1])
  await h.click('Supprimer définitivement')
  await page.waitForURL(BASE + '/')
  await assert.rejects(api('/auth/me', { token }))
  assert.ok(email)
  await browser.close()
})

test('équipe : invitation, accès, retrait ; deux agences ne se voient pas', async () => {
  const { token } = await newAccount()
  await api('/agence/open', { method: 'POST', token, body: { example: false } }).catch(() => undefined)
  const browser = await launch()
  const page = await (await signedInContext(browser, token)).newPage()
  const h = hands(page)
  await page.goto(BASE + '/agence')
  await h.main.waitFor()
  await wait(800)
  const start = page.getByRole('button', { name: /Créer mon agence|Ouvrir|Commencer/ }).first()
  if (await start.count()) await start.click()
  await h.go('/agence/reglages?onglet=equipe')
  await h.click('Inviter un conseiller')
  const guest = `conseil+${Date.now()}@example.fr`
  await h.fill('Nom', 'Dominique Conseil')
  await h.fill('Email', guest)
  const from = logSize()
  await h.click('Envoyer l’invitation')
  await h.click('Oui, envoyer')
  await h.toast('Invitation envoyée.')
  await fromLog(/vous invite/g, from)
  // L'invité se connecte avec son adresse, puis accepte
  const s = await newAccount(guest)
  const theirs = await (await signedInContext(browser, s.token)).newPage()
  await theirs.goto(BASE + '/agence')
  await theirs.getByRole('button', { name: /Rejoindre/ }).click()
  await theirs.getByRole('heading', { name: 'Bonjour Dominique' }).waitFor()
  assert.ok(Array.isArray(await api('/agence/deals', { token: s.token })))
  await page.reload()
  await h.click('Retirer')
  await h.click('Retirer')
  await wait(800)
  await assert.rejects(api('/agence/deals', { token: s.token }))

  // Cloisonnement : une autre agence reçoit « introuvable »
  const other = await openSpace(true)
  const [deal] = await api('/agence/deals', { token: other.token })
  const [client] = await api('/agence/clients', { token: other.token })
  await assert.rejects(api(`/agence/deals/${deal.id}`, { token }), /404/)
  await assert.rejects(api(`/agence/clients/${client.id}`, { token }), /404/)
  await browser.close()
})
