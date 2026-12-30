import fs from 'node:fs'
import { chromium } from 'playwright'

/**
 * Outils communs des parcours. L'API tourne en local sans service d'email : chaque email est écrit
 * dans son journal, d'où l'on relit les liens et les codes.
 */
export const BASE = process.env.E2E_BASE ?? 'http://localhost:5173'
export const API = process.env.E2E_API ?? 'http://localhost:5000/api'
export const API_LOG = process.env.E2E_API_LOG ?? '/tmp/bailio-api.log'
export const SHOTS = new URL('./captures/', import.meta.url).pathname
fs.mkdirSync(SHOTS, { recursive: true })

export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** Taille du journal (en octets) : on ne relit que ce qui est écrit après. */
export const logSize = () => fs.statSync(API_LOG).size

/** Cherche un motif dans le journal de l'API, écrit après la position `after`. */
export async function fromLog(re, after, timeout = 15000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const text = fs.readFileSync(API_LOG).subarray(after).toString('utf8')
    const m = [...text.matchAll(re)]
    if (m.length) return m
    await wait(250)
  }
  throw new Error(`Introuvable dans le journal de l'API : ${re}`)
}

export async function launch() {
  return chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
}

/** Relève les erreurs de la page : exceptions, erreurs console, réponses API en erreur. */
export function watch(page, errors, { allow = [] } = {}) {
  page.on('pageerror', (e) => errors.push(`exception ${page.url()} ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !allow.some((a) => m.text().includes(a))) errors.push(`console ${page.url()} ${m.text()}`)
  })
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 400 && !allow.some((a) => r.url().includes(a))) errors.push(`http ${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`)
  })
}

export const shot = (page, name) => page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true })

/** Appel direct de l'API (préparation des données). */
export async function api(path, { method = 'GET', body, token } = {}) {
  const r = await fetch(API + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.message ?? ''}`)
  return j.data
}

/** Nouveau compte : lien magique demandé, relu dans le journal, vérifié. Renvoie le jeton de session. */
export async function newAccount(email = `e2e+${Date.now()}${Math.floor(Math.random() * 1000)}@example.fr`) {
  const before = logSize()
  await api('/auth/magic-link', { method: 'POST', body: { email, signup: true } })
  const [m] = await fromLog(/connexion\/lien\?jeton=([^\s)&]+)/g, before)
  const s = await api('/auth/magic-link/verify', { method: 'POST', body: { token: decodeURIComponent(m[1]) } })
  return { email, token: s.sessionToken }
}

/** Contexte de navigateur déjà connecté avec ce jeton de session. */
export async function signedInContext(browser, token, viewport = { width: 1280, height: 900 }) {
  const origin = new URL(BASE).origin
  return browser.newContext({ viewport, storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'bailio.session', value: token }] }] } })
}

/** Espace ouvert sans mot de passe, comme depuis l'accueil. */
export async function openSpace(example = false) {
  const s = await api('/agence/open', { method: 'POST', body: { example } })
  return { token: s.sessionToken, user: s.user }
}

/** Photo ou fichier de test (photo libre de droits du dossier d'exemple). */
export const PHOTO = new URL('../server/assets/example/edl.jpg', import.meta.url).pathname
export const PHOTO2 = new URL('../server/assets/example/salon.jpg', import.meta.url).pathname

/** Gestes courants sur une page de l'espace. */
export function hands(page) {
  const main = page.locator('main')
  const dialog = () => page.getByRole('dialog').last()
  /** Cherche dans la fenêtre ouverte s'il y en a une, sinon dans la page ; attend qu'elle s'ouvre ou se ferme. */
  const find = async (what, get, within) => {
    for (const end = Date.now() + 10000; ; await wait(100)) {
      const at = get(within ?? ((await page.getByRole('dialog').count()) ? dialog() : main))
      if (await at.isVisible().catch(() => false)) return at
      if (Date.now() > end) throw new Error(`Introuvable : ${what} (${page.url()})`)
    }
  }
  const field = (label, nth, within) => find(`champ « ${label} »`, (r) => r.getByLabel(label, { exact: true }).nth(nth), within)
  const h = {
    main,
    dialog,
    go: (path) => page.goto(BASE + path).then(() => page.locator('main h1').first().waitFor()),
    /** Bouton de la page, ou de la fenêtre ouverte s'il y en a une. */
    click: async (name, { exact = true, within } = {}) => (await find(`bouton « ${name} »`, (r) => r.getByRole('button', { name, exact }).first(), within)).click(),
    fill: async (label, value, { within, nth = 0 } = {}) => {
      const f = await field(label, nth, within)
      await f.fill(value)
      await f.blur()
    },
    pick: async (label, option, { within, nth = 0 } = {}) => (await field(label, nth, within)).selectOption({ label: option }),
    toast: (text) => page.getByText(text).first().waitFor({ timeout: 15000 }),
    /** Clique et vérifie qu'un vrai PDF revient. */
    pdf: async (name, opts) => {
      const [r] = await Promise.all([page.waitForResponse((x) => (x.headers()['content-type'] ?? '').includes('application/pdf'), { timeout: 60000 }), h.click(name, opts)])
      if (r.status() !== 200) throw new Error(`PDF « ${name} » : ${r.status()}`)
      await wait(150)
    },
    sign: async () => {
      const c = page.locator('canvas').last()
      await c.scrollIntoViewIfNeeded()
      const b = await c.boundingBox()
      await page.mouse.move(b.x + 40, b.y + 50)
      await page.mouse.down()
      await page.mouse.move(b.x + 120, b.y + 25, { steps: 5 })
      await page.mouse.move(b.x + 200, b.y + 60, { steps: 5 })
      await page.mouse.up()
    },
    upload: async (label, files, { within } = {}) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), h.click(label, { within })])
      await chooser.setFiles(files)
      await page.getByText(/fichiers? ajoutés?\./i).first().waitFor({ timeout: 20000 })
    },
    /** L'enregistrement automatique est parti. */
    saved: () => page.getByText('Enregistré', { exact: false }).first().waitFor({ timeout: 10000 }),
  }
  return h
}
