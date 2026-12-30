import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { BASE, SHOTS, api, launch, openSpace, signedInContext, watch } from '../lib.mjs'

/** Chaque écran, rempli avec l'agence d'exemple : aucune erreur, aucun débordement, aucune violation WCAG 2.1 AA (axe-core). */
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const PUBLIC = ['/', '/connexion', '/contact', '/mentions-legales', '/conditions', '/confidentialite', '/cookies', '/securite', '/accessibilite', '/locataire/x']
const PAGES = ['resume', 'documents', 'messages', 'repartition', 'vendeur', 'vendeur?onglet=conformite', 'profil-vendeur', 'bien', 'bien?onglet=details', 'bien?onglet=pieces', 'photos', 'estimation', 'estimation?onglet=ventes', 'estimation?onglet=diagnostics', 'mandat', 'acquereurs', 'diagnostics', 'prestations', 'annonce', 'annonce?onglet=photos', 'annonce?onglet=portails', 'affiche', 'compte-rendu', 'visites', 'offres', 'acquereur', 'compromis', 'conditions', 'sequestre', 'acte']

const { token } = await openSpace(true)
const deals = (await api('/agence/deals', { token })).sort((a, b) => a.ref.localeCompare(b.ref))
const clients = await api('/agence/clients', { token })
const prospects = await api('/agence/prospects', { token })
const buyer = clients.find((c) => c.name === 'Noé Témoin') ?? clients[0]
const paths = [
  '/agence', '/agence/ventes', '/agence/biens', '/agence/clients', '/agence/prospects', '/agence/compromis', '/agence/agenda', '/agence/statistiques', '/agence/carte',
  ...['moi', 'agence', 'bareme', 'equipe', 'trames', 'compte'].map((t) => `/agence/reglages?onglet=${t}`),
  ...['resume', 'infos', 'pret', 'documents', 'historique', 'ventes', 'recherches', 'panier', 'visites', 'offres'].map((t) => `/agence/clients/${buyer.id}?onglet=${t}`),
  `/agence/prospects/${prospects[0].id}`,
  ...PAGES.map((p) => `/agence/ventes/${deals[0].id}/${p}`),
  ...['mandat', 'compromis', 'conditions', 'sequestre', 'acte', 'acquereur'].map((p) => `/agence/ventes/${deals[2].id}/${p}`),
]

for (const [name, viewport] of [['ordinateur', { width: 1366, height: 900 }], ['téléphone', { width: 390, height: 844 }]])
  test(`tous les écrans sur ${name}`, async () => {
    const browser = await launch()
    const problems = []
    const work = [...PUBLIC.map((p) => [p, false]), ...paths.map((p) => [p, true])]
    const run = async () => {
      const anon = await (await browser.newContext({ viewport, locale: 'fr-FR' })).newPage()
      const mine = await (await signedInContext(browser, token, viewport)).newPage()
      for (const p of [anon, mine]) watch(p, problems, { allow: ['/tiles/', 'Failed to load resource'] })
      for (let job; (job = work.shift()); ) {
        const [path, signed] = job
        const page = signed ? mine : anon
        await page.goto(BASE + path)
        await page.locator('main h1').first().waitFor({ timeout: 20000 }).catch(() => problems.push(`${path} : pas de titre`))
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        if (wide > 1) problems.push(`${path} : déborde de ${wide} px`)
        await page.addScriptTag({ content: AXE })
        const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }))
        for (const v of r.violations) problems.push(`${path} : ${v.id}, ${v.help} : ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${(n.failureSummary ?? '').split('\n')[1] ?? ''}`).join(' | ')}`)
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${SHOTS}${viewport.width}${path.replace(/[0-9a-f-]{36}/, (x) => x.slice(0, 2)).replace(/[^a-z0-9]+/gi, '_')}.png` })
      }
    }
    await Promise.all([run(), run(), run()])
    await browser.close()
    assert.deepEqual(problems, [], problems.join('\n'))
  })
