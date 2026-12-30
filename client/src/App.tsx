import { Suspense, lazy, useEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ConfirmProvider, Loader, ToastProvider } from './components/kit'
import { AuthProvider, useAuth } from './lib/auth'
import { recoverOnce } from './lib/recover'
import { countVisit } from './lib/visits'
import { AnnoncePublique, Connexion, ConnexionLien, Contact, Entree, Gone, NotFound } from './pages/agence/public'

/** Les pages publiques dans le premier fichier ; l'espace agence et les pages légales téléchargés à la demande. */
function later<M>(load: () => Promise<M>) {
  let once: Promise<M> | null = null
  // Site mis à jour pendant la visite : l'ancien fichier n'existe plus, la page est rechargée une fois.
  const get = () =>
    (once ??= load().catch((e) => {
      once = null
      if (recoverOnce()) return new Promise<M>(() => undefined)
      throw e
    }))
  return <K extends keyof M>(name: K) => lazy(() => get().then((m) => ({ default: m[name] as ComponentType })))
}
const space = later(() => import('./pages/agence/index'))
const legal = later(() => import('./pages/legal/Legal'))
const [Shell, Accueil, Ventes, Vente, Biens, Clients, Client, Prospects, Prospect, Compromis, Agenda, Carte, Statistiques, Reglages, Compte] = (['Shell', 'Accueil', 'Ventes', 'Vente', 'Biens', 'Clients', 'Client', 'Prospects', 'Prospect', 'Compromis', 'Agenda', 'Carte', 'Statistiques', 'Reglages', 'Compte'] as const).map((n) => space(n))
const [MentionsLegales, Conditions, Confidentialite, Cookies, Accessibilite, Securite] = (['MentionsLegales', 'Conditions', 'Confidentialite', 'Cookies', 'Accessibilite', 'Securite'] as const).map((n) => legal(n))

function RequireAuth({ children, to = '/' }: { children: ReactNode; to?: string }) {
  const { user, loading } = useAuth()
  if (loading) return <Loader />
  return user ? <>{children}</> : <Navigate to={to} replace />
}

/** Une fiche par adresse : rien ne passe d'un client ou d'une vente à l'autre. */
function ById({ page: P }: { page: ComponentType }) {
  const { id } = useParams()
  return <P key={id} />
}

/** À chaque page : titre de l'onglet repris du h1, retour en haut, mesure d'audience. */
function PageEffects() {
  const { pathname } = useLocation()
  const last = useRef('')
  useEffect(() => {
    if (last.current === pathname) return
    const same = last.current.split('/').slice(0, 4).join('/') === pathname.split('/').slice(0, 4).join('/')
    last.current = pathname
    if (!same) window.scrollTo(0, 0)
    countVisit(pathname)
  }, [pathname])
  useEffect(() => {
    if (pathname.startsWith('/annonce/')) return
    const set = () => {
      const h = document.querySelector('h1')?.textContent?.trim()
      document.title = pathname === '/' ? 'Bailio · Le logiciel des agents immobiliers' : h ? `${h} · Bailio` : 'Bailio'
    }
    set()
    const o = new MutationObserver(set)
    o.observe(document.getElementById('root')!, { childList: true, subtree: true })
    return () => o.disconnect()
  }, [pathname])
  return null
}

/** Anciennes adresses de l'espace propriétaire. */
const OLD_SPACE = ['/espace/*', '/inscription', '/commencer/*', '/importer', '/tarifs', '/fonctionnalites/*', '/demo', '/changer-pour-bailio']
/** Liens remis à des tiers par l'ancien service, et anciennes pages d'information. */
const OLD_LINKS = ['/locataire/:code', '/dossier/:code', '/signer/:code', '/signature/:code', '/candidature/:code', '/suivi-candidature/:code', '/edl/:id', '/invitation/:token', '/bienvenue/:id', '/reprendre', '/espace-locataire', '/guides/*', '/actualites', '/modeles/*', '/simulateurs/*', '/bail/*', '/gestion-locative/*', '/a-propos', '/avis', '/avis-testeur', '/cgv', '/prix-et-remboursement']

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <ConfirmProvider>
            <BrowserRouter>
              <a className="skip-link" href="#contenu">Aller au contenu</a>
              <PageEffects />
              <Suspense fallback={<Loader />}>
                <Routes>
                  <Route path="/" element={<Entree />} />
                  <Route path="/connexion" element={<Connexion />} />
                  <Route path="/connexion/lien" element={<ConnexionLien />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/annonce/:code" element={<AnnoncePublique />} />
                  <Route path="/compte" element={<RequireAuth to="/connexion"><Compte /></RequireAuth>} />
                  <Route path="/mentions-legales" element={<MentionsLegales />} />
                  <Route path="/conditions" element={<Conditions />} />
                  <Route path="/confidentialite" element={<Confidentialite />} />
                  <Route path="/cookies" element={<Cookies />} />
                  <Route path="/accessibilite" element={<Accessibilite />} />
                  <Route path="/securite" element={<Securite />} />
                  <Route path="/agence" element={<RequireAuth><Shell /></RequireAuth>}>
                    <Route index element={<Accueil />} />
                    <Route path="ventes" element={<Ventes />} />
                    <Route path="ventes/:id/:page?" element={<ById page={Vente} />} />
                    <Route path="biens" element={<Biens />} />
                    <Route path="clients" element={<Clients />} />
                    <Route path="clients/:id" element={<ById page={Client} />} />
                    <Route path="prospects" element={<Prospects />} />
                    <Route path="prospects/:id" element={<ById page={Prospect} />} />
                    <Route path="compromis" element={<Compromis />} />
                    <Route path="agenda" element={<Agenda />} />
                    <Route path="carte" element={<Carte />} />
                    <Route path="statistiques" element={<Statistiques />} />
                    <Route path="reglages" element={<Reglages />} />
                    <Route path="*" element={<Navigate to="/agence" replace />} />
                  </Route>
                  {OLD_SPACE.map((p) => <Route key={p} path={p} element={<Navigate to="/" replace />} />)}
                  {OLD_LINKS.map((p) => <Route key={p} path={p} element={<Gone />} />)}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}
