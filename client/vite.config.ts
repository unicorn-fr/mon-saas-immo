import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

declare const process: { env: Record<string, string | undefined> }

// Adresse publique du site : balises canoniques, partage, robots.txt et plan du site.
const SITE_URL = (process.env.VITE_SITE_URL || 'https://bailio.fr').replace(/\/$/, '')

/** Pages publiques : titre et description propres, dans le plan du site et dans llms.txt. */
const PAGES: Array<[path: string, title: string, description: string]> = [
  ['/contact', 'Contact', 'Une question sur Bailio, le logiciel des agents immobiliers ? Laissez votre numéro ou votre email.'],
  ['/securite', 'Sécurité', 'Hébergement en Suisse, sauvegardes, connexion par lien : ce que Bailio met réellement en place.'],
  ['/mentions-legales', 'Mentions légales', 'Éditeur, hébergeur et contact du site Bailio.'],
  ['/conditions', 'Conditions d’utilisation', 'Les conditions d’utilisation de Bailio, le logiciel des agents immobiliers.'],
  ['/confidentialite', 'Confidentialité', 'Les données que Bailio conserve, pourquoi, combien de temps, et vos droits.'],
  ['/cookies', 'Cookies', 'Bailio n’utilise aucun cookie ni traceur.'],
  ['/accessibilite', 'Accessibilité', 'Déclaration d’accessibilité de Bailio.'],
]
/** Espaces et liens privés, ou propres à une personne : hors des moteurs de recherche. */
const PRIVATE = ['/agence', '/annonce/', '/connexion', '/compte', '/api/']

const LLMS_TXT = `# Bailio

> Le logiciel des agents immobiliers en France : estimation sur les ventes réelles publiées par l'État, avis de valeur, mandat et registre, annonce avec ses mentions obligatoires, rapprochement des acquéreurs, visites, offres, compromis, délai de rétractation, conditions suspensives, honoraires et répartition.

L'espace s'ouvre sans mot de passe. Bailio ne signe ni n'envoie rien sans l'accord du conseiller. Les modèles de mandat et de compromis doivent être relus par un professionnel du droit. L'ancien service de Bailio pour les propriétaires bailleurs est arrêté.

## Pages

- [Accueil](${SITE_URL}/)
${PAGES.map(([p, t, d]) => `- [${t}](${SITE_URL}${p}): ${d}`).join('\n')}
`

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** Une page HTML par page publique (dist/contact.html…), servie par Caddy avant index.html. */
function pageHtml(base: string, [path, title, description]: (typeof PAGES)[number]) {
  const set = (html: string, re: RegExp, v: string) => html.replace(re, (_, a: string) => `${a}${esc(v)}"`)
  let h = base.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)} · Bailio</title>`)
  h = set(h, /(<meta name="description" content=")[^"]*"/, description)
  h = set(h, /(<link rel="canonical" href=")[^"]*"/, `${SITE_URL}${path}`)
  h = set(h, /(<meta property="og:title" content=")[^"]*"/, title)
  h = set(h, /(<meta property="og:description" content=")[^"]*"/, description)
  return set(h, /(<meta property="og:url" content=")[^"]*"/, `${SITE_URL}${path}`)
}

function site(): Plugin {
  return {
    name: 'bailio-site',
    enforce: 'post',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', SITE_URL),
    generateBundle(_, bundle) {
      const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source })
      const index = bundle['index.html']
      if (index?.type === 'asset') for (const p of PAGES) emit(`${p[0].slice(1)}.html`, pageHtml(String(index.source), p))
      emit('robots.txt', ['User-agent: *', 'Allow: /', ...PRIVATE.map((p) => `Disallow: ${p}`), '', `Sitemap: ${SITE_URL}/sitemap.xml`, ''].join('\n'))
      emit('llms.txt', LLMS_TXT)
      emit('sitemap.xml', ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...['/', ...PAGES.map(([p]) => p)].map((p) => `  <url><loc>${SITE_URL}${p}</loc></url>`), '</urlset>', ''].join('\n'))
    },
  }
}

export default defineConfig({
  plugins: [react(), site()],
  server: {
    port: 5173,
    // En développement, /api est relayé vers l'API locale.
    proxy: { '/api': 'http://localhost:5000' },
  },
  // Mêmes en-têtes de sécurité qu'en ligne (deploy/vps/Caddyfile), pour les vérifier en local.
  preview: { proxy: { '/api': 'http://localhost:5000' }, headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests" } },
  build: {
    target: ['es2020', 'safari14', 'chrome87', 'firefox78', 'edge88'],
    rollupOptions: {
      output: {
        // Bibliothèques à part : gardées en cache d'une mise à jour à l'autre.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          return /node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'react' : 'vendor'
        },
      },
    },
  },
})
