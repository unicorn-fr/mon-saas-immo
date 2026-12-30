import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Wordmark } from '../../components/Logo'
import { Loader, Modal, errorMessage, useToast } from '../../components/kit'
import { CONTACT_EMAIL, EDITOR } from '../../config'
import { API_BASE, api } from '../../lib/api'
import { useAuth, type User } from '../../lib/auth'
import { B, Choice, Icon, I, Note, Pill, Text, eur, useApi } from './ui'

/** Pages publiques : l'entrée, la connexion, l'annonce d'un bien, le contact. */

interface Session { sessionToken: string; user: User }

export function Foot() {
  return (
    <nav className="foot" aria-label="Informations">
      <Link to="/contact">Contact</Link>
      <Link to="/mentions-legales">Mentions légales</Link>
      <Link to="/conditions">Conditions</Link>
      <Link to="/confidentialite">Confidentialité</Link>
      <Link to="/cookies">Cookies</Link>
      <Link to="/securite">Sécurité</Link>
      <Link to="/accessibilite">Accessibilité</Link>
    </nav>
  )
}

export function Page({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <>
      <main id="contenu" tabIndex={-1} className="doc" style={wide ? { maxWidth: 980 } : undefined}>
        <Link to="/" aria-label="Bailio, accueil" style={{ alignSelf: 'flex-start' }}><Wordmark size={28} /></Link>
        <h1 style={{ marginTop: 18 }}>{title}</h1>
        {children}
      </main>
      <footer className="doc" style={{ paddingTop: 0, paddingBottom: 40 }}><Foot /></footer>
    </>
  )
}

const ROUTE: Array<[string, string]> = [
  ['Estimation', 'Les ventes réelles autour du bien, l’avis de valeur en PDF.'],
  ['Mandat', 'Honoraires, durée et registre numéroté tout seuls.'],
  ['Commercialisation', 'L’annonce avec ses mentions, l’affiche, les acquéreurs rapprochés.'],
  ['Offre', 'Chaque visite et chaque offre au même endroit.'],
  ['Compromis', 'Délai de rétractation, conditions et séquestre suivis au jour près.'],
  ['Acte', 'La fiche du notaire, les honoraires et la part de chacun.'],
]

export function Entree() {
  const { user, loading, signIn } = useAuth()
  if (loading) return <Loader />
  if (user) return <Navigate to="/agence" replace />
  const open = async (example: boolean) => {
    const s = await api<Session>('/agence/open', { method: 'POST', body: { example }, timeout: 60_000 })
    signIn(s.sessionToken, s.user)
  }
  return (
    <main id="contenu" tabIndex={-1} className="entry">
      <div className="entry__side">
        <Wordmark size={30} />
        <div className="stack" style={{ gap: 22 }}>
          <h1>Toute la vente, sur un fil.</h1>
          <p className="lead">Le logiciel des agents immobiliers, de l’estimation à l’acte.</p>
          <div className="row" style={{ gap: 12 }}>
            <B kind="main" onClick={() => open(false)}>Ouvrir mon espace</B>
            <B onClick={() => open(true)}>Voir avec un exemple</B>
          </div>
          <p className="small muted">Sans mot de passe ni inscription. Votre espace reste dans ce navigateur jusqu’à ce que vous ajoutiez votre email.</p>
          <p><Link to="/connexion">J’ai déjà un espace</Link></p>
        </div>
        <Foot />
      </div>
      <div className="entry__show">
        <ol className="route" aria-label="Les étapes d’une vente">{ROUTE.map(([t, s]) => <li key={t}><b>{t}</b><span>{s}</span></li>)}</ol>
      </div>
    </main>
  )
}

export function Connexion() {
  const { user } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  if (user) return <Navigate to="/agence" replace />
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Indiquez une adresse email valide.')
    await api('/auth/magic-link', { method: 'POST', body: { email: email.trim() } }).then(() => setSent(true)).catch((x) => setError(errorMessage(x)))
  }
  return (
    <Page title={sent ? 'Regardez vos emails.' : 'Retrouver mon espace'}>
      {sent ? (
        <>
          <p>Un lien de connexion part vers <strong>{email}</strong>. Il est valable 30 minutes.</p>
          <p className="muted">Rien reçu ? Regardez dans les indésirables.</p>
          <div><B onClick={() => setSent(false)}>Changer d’adresse</B></div>
        </>
      ) : (
        <form onSubmit={submit} noValidate className="stack" style={{ maxWidth: 460 }}>
          <p>Pas de mot de passe : vous recevez un lien par email.</p>
          <Text label="Email" type="email" value={email} onChange={setEmail} />
          {error ? <Note tone="warn" title="Erreur">{error}</Note> : null}
          <div className="row"><B kind="main" type="submit">Recevoir mon lien</B><Link to="/">Pas encore d’espace</Link></div>
        </form>
      )}
    </Page>
  )
}

export function ConnexionLien() {
  const [q] = useSearchParams()
  const { signIn, user, loading } = useAuth()
  const nav = useNavigate()
  const [error, setError] = useState('')
  const [other, setOther] = useState<Session | null>(null)
  const once = useRef(false)
  useEffect(() => {
    if (loading || once.current) return
    once.current = true
    api<Session>('/auth/magic-link/verify', { method: 'POST', body: { token: q.get('jeton') ?? '' } })
      .then((s) => {
        // Lien d'un autre compte déjà ouvert ici : on demande avant de changer d'espace.
        if (user?.email && user.id !== s.user.id) return setOther(s)
        signIn(s.sessionToken, s.user)
        nav('/agence', { replace: true })
      })
      .catch((e) => setError(errorMessage(e)))
  }, [loading, user, q, signIn, nav])
  if (error) return <Page title="Lien expiré."><p>{error}</p><div><B kind="main" to="/connexion">Recevoir un nouveau lien</B></div></Page>
  if (other)
    return (
      <Page title="Changer d’espace ?">
        <p>Vous êtes connecté avec <strong>{user?.email}</strong>. Ce lien ouvre l’espace de <strong>{other.user.email}</strong>.</p>
        <Note tone="warn" title="Vous n’avez pas demandé ce lien ?">Restez dans votre espace : sinon vos saisies iraient dans l’autre compte.</Note>
        <div className="row">
          <B kind="main" onClick={async () => { await fetch(`${API_BASE}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${other.sessionToken}` } }).catch(() => undefined); nav('/agence', { replace: true }) }}>Rester dans mon espace</B>
          <B onClick={() => { signIn(other.sessionToken, other.user); nav('/agence', { replace: true }) }}>Ouvrir l’autre espace</B>
        </div>
      </Page>
    )
  return <Loader />
}

export function Contact() {
  const [need, setNeed] = useState<string>('QUESTION')
  const [who, setWho] = useState('')
  const [details, setDetails] = useState('')
  const [trap, setTrap] = useState('')
  const [sent, setSent] = useState(false)
  if (sent) return <Page title="C’est noté."><p>Votre demande est arrivée. Nous revenons vers vous sous deux jours ouvrés.</p><div><B to="/">Retour à l’accueil</B></div></Page>
  return (
    <Page title="Contact">
      <form className="stack" onSubmit={(e) => e.preventDefault()} noValidate>
        <Choice label="Votre demande" value={need} onChange={(v) => v && setNeed(v)} options={[['QUESTION', 'Une question'], ['AGENCY', 'Équiper mon agence'], ['PROBLEM', 'Un problème'], ['OTHER', 'Autre chose']]} />
        <Text label="Votre téléphone ou votre email" value={who} onChange={setWho} />
        <Text label="Un mot de plus (facultatif)" rows={4} max={1000} value={details} onChange={setDetails} />
        <div hidden aria-hidden="true"><input tabIndex={-1} autoComplete="off" name="website" aria-label="Ne pas remplir" value={trap} onChange={(e) => setTrap(e.target.value)} /></div>
        <p className="small muted">Votre demande nous arrive par email et n’est pas enregistrée par le site. <Link to="/confidentialite">Vos droits</Link></p>
        <div><B kind="main" type="submit" onClick={async () => { await api('/contact', { method: 'POST', body: { need, details: details || null, page: 'Contact', website: trap || null, ...(who.includes('@') ? { email: who.trim() } : { phone: who.trim() }) } }); setSent(true) }}>Envoyer</B></div>
      </form>
      <p>Ou écrivez à <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{EDITOR.phone ? <>, ou appelez le <a href={`tel:${EDITOR.phone.replace(/[^\d+]/g, '')}`}>{EDITOR.phone}</a></> : null}.</p>
    </Page>
  )
}

/** Anciens liens de l'ancien Bailio (locataire, candidat, signature…). */
export const Gone = () => (
  <Page title="Ce service n’est plus en ligne.">
    <p>Bailio est devenu le logiciel des agences immobilières. Les liens de location (dossier, signature, candidature, espace du locataire) ne fonctionnent plus.</p>
    <p>Locataire ou candidat : adressez-vous directement à votre propriétaire.</p>
    <p>Propriétaire : vos anciens documents restent à télécharger dans <Link to="/compte">votre compte</Link>. Une question : <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
  </Page>
)
export const NotFound = () => <Page title="Page introuvable."><p>Cette page n’existe pas ou n’existe plus.</p><div><B to="/">Retour à l’accueil</B></div></Page>

interface Ad { ref: string; hook: string; description: string; photos: string[]; priceCents: number; kindLabel: string; city: string; postalCode: string; surface: number | null; rooms: number | null; bedrooms: number | null; floor: string | null; year: string | null; heating: string | null; outdoors: string[]; dpe: string; ges: string; legal: string[]; agency: { name: string; phone: string | null; contact: string; card: string | null } }

export function AnnoncePublique() {
  const { code = '' } = useParams()
  const toast = useToast()
  const { data: a, error } = useApi<Ad>(`/annonce/${code}`, 0)
  const [big, setBig] = useState<number | null>(null)
  const [v, setV] = useState({ name: '', email: '', phone: '', message: 'Bonjour, je souhaite visiter ce bien.' })
  const [sent, setSent] = useState(false)
  useEffect(() => {
    if (a) document.title = `${a.hook || a.kindLabel}, ${a.city} · ${a.agency.name}`
  }, [a])
  if (error) return <Page title="Cette annonce n’est plus en ligne."><p>Le bien est sans doute vendu ou sous offre.</p></Page>
  if (!a) return <Loader />
  const src = (id: string) => `${API_BASE}/api/annonce/${code}/photo/${id}`
  const facts = ([[a.surface ? `${String(a.surface).replace('.', ',')} m²` : '', 'surface'], [a.rooms, 'pièces'], [a.bedrooms, 'chambres'], [a.floor, 'étage'], [a.year, 'construction'], [a.heating, 'chauffage']] as Array<[string | number | null, string]>).filter(([x]) => x)
  const shown = a.photos.slice(0, a.photos.length >= 3 ? 3 : 1)
  return (
    <main id="contenu" tabIndex={-1} className="ad">
      <p className="muted"><strong style={{ color: 'var(--ink)' }}>{a.agency.name}</strong>{a.agency.phone ? <>, <a href={`tel:${a.agency.phone.replace(/[^\d+]/g, '')}`}>{a.agency.phone}</a></> : null}</p>
      {shown.length ? <div className="ad__photos" style={shown.length === 1 ? { gridTemplateColumns: '1fr' } : undefined}>{shown.map((p, i) => <button key={p} type="button" aria-label={`Agrandir la photo ${i + 1} sur ${a.photos.length}`} onClick={() => setBig(i)}><img src={src(p)} alt={`${a.kindLabel} à ${a.city}, photo ${i + 1}`} /></button>)}</div> : null}
      {a.photos.length > 3 ? <div><B sm onClick={() => setBig(0)}>Voir les {a.photos.length} photos</B></div> : null}
      <div className="cols">
        <div className="stack" style={{ gap: 18 }}>
          <div><h1 style={{ fontSize: 'clamp(28px, 4vw, 42px)' }}>{a.hook || `${a.kindLabel} à ${a.city}`}</h1><p className="muted" style={{ marginTop: 6 }}>{a.kindLabel}, {a.postalCode} {a.city}, réf. {a.ref}</p></div>
          <div className="dealhead__price num">{eur(a.priceCents)}</div>
          <div className="row" style={{ gap: 8 }}>{facts.map(([x, l]) => <Pill key={l}><strong>{x}</strong>&nbsp;{l}</Pill>)}{a.outdoors.map((o) => <Pill key={o}>{o}</Pill>)}</div>
          <p style={{ whiteSpace: 'pre-line', maxWidth: '68ch' }}>{a.description}</p>
          {a.dpe ? <div className="row"><span className="dpe" style={{ background: `var(--dpe${a.dpe})` }}>{a.dpe}</span> Énergie {a.ges ? <><span className="dpe" style={{ background: `var(--dpe${a.ges})` }}>{a.ges}</span> Climat</> : null}</div> : null}
          <div className="small muted stack" style={{ gap: 4 }}>{a.legal.map((l) => <p key={l}>{l}</p>)}{a.agency.card ? <p>Carte professionnelle : {a.agency.card}.</p> : null}</div>
        </div>
        <aside className="card" style={{ alignSelf: 'start' }}>
          {sent ? <Note tone="ok" title="Message envoyé">{a.agency.contact || a.agency.name} vous recontacte.</Note> : (
            <form className="stack" onSubmit={(e) => e.preventDefault()} noValidate>
              <h2 style={{ fontSize: 21 }}>Visiter ce bien</h2>
              <Text label="Votre nom" value={v.name} onChange={(name) => setV({ ...v, name })} />
              <Text label="Email" type="email" value={v.email} onChange={(email) => setV({ ...v, email })} />
              <Text label="Téléphone (facultatif)" type="tel" value={v.phone} onChange={(phone) => setV({ ...v, phone })} />
              <Text label="Message" rows={3} max={1500} value={v.message} onChange={(message) => setV({ ...v, message })} />
              <B kind="main" type="submit" onClick={async () => { await api(`/annonce/${code}/contact`, { method: 'POST', body: v }); toast.show('Message envoyé.'); setSent(true) }}><Icon d={I.mail} /> Envoyer ma demande</B>
              <p className="small muted">{a.agency.name} reçoit ces informations pour vous répondre, avec Bailio comme prestataire. Le téléphone est facultatif. <Link to="/confidentialite">Vos droits</Link></p>
            </form>
          )}
        </aside>
      </div>
      <Modal open={big !== null} onClose={() => setBig(null)} title={`Photo ${(big ?? 0) + 1} sur ${a.photos.length}`} width={1000} actions={a.photos.length > 1 ? <><B onClick={() => setBig(((big ?? 0) + a.photos.length - 1) % a.photos.length)}>Précédente</B><B onClick={() => setBig(((big ?? 0) + 1) % a.photos.length)}>Suivante</B></> : undefined}>
        {big !== null ? <img src={src(a.photos[big])} alt={`Photo ${big + 1}`} style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain' }} /> : null}
      </Modal>
      <Foot />
    </main>
  )
}
