import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Loader, LoadError, Modal, useConfirm, useToast } from '../../components/kit'
import { SignaturePad } from '../../components/SignaturePad'
import { api, pdfUrl } from '../../lib/api'
import { memberName, useAgency } from './shell'
import { APPT, KINDS, STATUS, STATUS_TONE, type Appt, type ClientRow, type DealRow, type Json, type Status } from './types'
import { B, Card, Choice, Empty, Head, Icon, I, Note, Num, Photo, Pick, Pill, Tabs, Text, day, eur, hour, isoDay, longDay, plain, useApi, usePdf } from './ui'

/** Accueil et listes de l'agence. Filtres gardés dans l'adresse : le retour du navigateur les retrouve. */

export const StatusPill = ({ s }: { s: Status }) => <Pill tone={STATUS_TONE[s]}>{STATUS[s]}</Pill>

export function useQuery() {
  const [p, set] = useSearchParams()
  const get = (k: string) => p.get(k) ?? ''
  const put = (o: Record<string, string | null>) =>
    set((prev) => {
      const n = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(o)) if (v) n.set(k, v); else n.delete(k)
      if (!('page' in o)) n.delete('page')
      return n
    }, { replace: true })
  return { get, put }
}
type Q = ReturnType<typeof useQuery>

const PER_PAGE = 25
function usePage<T>(rows: T[], q: Q) {
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE))
  const n = Math.min(pages, Math.max(1, Number(q.get('page')) || 1))
  const nav =
    pages > 1 ? (
      <nav className="row" aria-label="Pages" style={{ justifyContent: 'center' }}>
        <B sm disabled={n === 1} onClick={() => q.put({ page: String(n - 1) })}>Précédent</B>
        <span className="num">Page {n} sur {pages}</span>
        <B sm disabled={n === pages} onClick={() => q.put({ page: String(n + 1) })}>Suivant</B>
      </nav>
    ) : null
  return { rows: rows.slice((n - 1) * PER_PAGE, n * PER_PAGE), nav }
}

function Sort({ k, q, children, first = 'desc' }: { k: string; q: Q; children: ReactNode; first?: 'asc' | 'desc' }) {
  const [cur, dir] = (q.get('tri') || '').split('-')
  const on = cur === k
  const next = on ? (dir === 'desc' ? 'asc' : 'desc') : first
  return (
    <th scope="col" aria-sort={on ? (dir === 'desc' ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className="sort" onClick={() => q.put({ tri: `${k}-${next}` })}>
        {children} <span aria-hidden>{on ? (dir === 'desc' ? '↓' : '↑') : '↕'}</span>
      </button>
    </th>
  )
}
function sortBy<T>(rows: T[], q: Q, keys: Record<string, (r: T) => string | number | null | undefined>) {
  const [k, dir] = (q.get('tri') || '').split('-')
  const f = keys[k]
  if (!f) return rows
  const s = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const [x, y] = [f(a), f(b)]
    if (x === y) return 0
    if (x === null || x === undefined || x === '') return 1
    if (y === null || y === undefined || y === '') return -1
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr')) * s
  })
}

export function Scope({ q, w = 3 }: { q: Q; w?: number }) {
  const { me } = useAgency()
  if (me.members.length < 2) return null
  return <Pick label="Conseiller" w={w} value={q.get('conseiller')} onChange={(v) => q.put({ conseiller: v })} empty="Toute l’agence" options={[['moi', 'Moi'], ...me.members.filter((m) => m.id !== me.member!.id && m.accepted).map((m) => [m.id, m.name] as [string, string])]} />
}
const inScope = (q: Q, me: { member: { id: string } | null }, memberId: string) => {
  const v = q.get('conseiller')
  return !v || memberId === (v === 'moi' ? me.member!.id : v)
}

/** Filtres communs aux ventes et aux biens. */
function useDealFilters(q: Q, rows: DealRow[]) {
  const { me } = useAgency()
  return useMemo(() => {
    const n = (k: string) => (q.get(k) ? Number(q.get(k)) : null)
    const words = plain(q.get('q')).split(/\s+/).filter(Boolean)
    const between = (v: number | null, a: string, b: string) => (n(a) === null || (v !== null && v >= n(a)!)) && (n(b) === null || (v !== null && v <= n(b)!))
    return rows.filter((d) => {
      const p = d.property
      const text = plain([d.ref, d.mandate?.number, ...d.sellers.map((s) => s.name), ...d.buyers.map((s) => s.name), p.address, p.city, p.postalCode].join(' '))
      return words.every((w) => text.includes(w)) && inScope(q, me, d.memberId) && (!q.get('type') || p.kind === q.get('type')) && (!q.get('statut') || d.status === q.get('statut')) && (!q.get('ville') || plain(`${p.postalCode} ${p.city}`).includes(plain(q.get('ville')))) && between(d.priceCents ?? d.estimate?.priceCents ?? null, 'prixmin', 'prixmax') && between(p.surface, 'surfmin', 'surfmax') && (n('pieces') === null || (p.rooms ?? 0) >= n('pieces')!) && (!q.get('favoris') || d.favorite) && (!q.get('discret') || d.offMarket) && (!q.get('dpe') || q.get('dpe').includes(p.dpe || '-'))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q.get('q'), q.get('type'), q.get('statut'), q.get('ville'), q.get('prixmin'), q.get('prixmax'), q.get('surfmin'), q.get('surfmax'), q.get('pieces'), q.get('favoris'), q.get('discret'), q.get('conseiller'), q.get('dpe'), me])
}
const MORE = ['prixmin', 'prixmax', 'surfmin', 'surfmax', 'pieces', 'favoris', 'discret', 'dpe']
const FILTERS = ['q', 'type', 'statut', 'ville', 'conseiller', ...MORE]

function DealFilters({ q, count }: { q: Q; count: number }) {
  const { me } = useAgency()
  const [more, setMore] = useState(MORE.some((k) => q.get(k)))
  const active = FILTERS.filter((k) => q.get(k))
  const name = (k: string) => {
    const v = q.get(k)
    const e = () => eur(Number(v))
    return { q: `« ${v} »`, type: KINDS.find(([x]) => x === v)?.[1], statut: STATUS[v as Status], ville: v, conseiller: v === 'moi' ? 'Moi' : memberName(me, v), prixmin: `dès ${e()}`, prixmax: `jusqu’à ${e()}`, surfmin: `dès ${v} m²`, surfmax: `jusqu’à ${v} m²`, pieces: `${v} pièces et plus`, favoris: 'Favoris', discret: 'Vente discrète', dpe: `DPE ${v}` }[k] ?? v
  }
  return (
    <section className="card" aria-label="Filtres">
      <div className="form">
        <Text label="Rechercher" w={4} value={q.get('q')} onChange={(v) => q.put({ q: v })} placeholder="Référence, vendeur, adresse" />
        <Pick label="Statut" w={2} value={q.get('statut')} onChange={(v) => q.put({ statut: v })} empty="Tous" options={Object.entries(STATUS)} />
        <Pick label="Type" w={2} value={q.get('type')} onChange={(v) => q.put({ type: v })} empty="Tous" options={KINDS} />
        <Text label="Ville" w={2} value={q.get('ville')} onChange={(v) => q.put({ ville: v })} placeholder="Ville ou code postal" />
        <Scope q={q} w={2} />
        <div className="act" style={{ '--w': 2 } as React.CSSProperties}>
          <B onClick={() => setMore(!more)}>{more ? 'Moins de filtres' : 'Plus de filtres'}</B>
        </div>
        {more ? (
          <>
            <Num label="Prix minimum" money w={2} half value={q.get('prixmin') ? Number(q.get('prixmin')) : null} onChange={(v) => q.put({ prixmin: v ? String(v) : null })} />
            <Num label="Prix maximum" money w={2} half value={q.get('prixmax') ? Number(q.get('prixmax')) : null} onChange={(v) => q.put({ prixmax: v ? String(v) : null })} />
            <Num label="Surface min." suffix="m²" w={2} half value={q.get('surfmin') ? Number(q.get('surfmin')) : null} onChange={(v) => q.put({ surfmin: v ? String(v) : null })} />
            <Num label="Surface max." suffix="m²" w={2} half value={q.get('surfmax') ? Number(q.get('surfmax')) : null} onChange={(v) => q.put({ surfmax: v ? String(v) : null })} />
            <Num label="Pièces min." w={2} half value={q.get('pieces') ? Number(q.get('pieces')) : null} onChange={(v) => q.put({ pieces: v ? String(v) : null })} />
            <Pick label="DPE" w={2} half value={q.get('dpe')} onChange={(v) => q.put({ dpe: v })} empty="Tous" options={[['ABC', 'A à C'], ['DE', 'D ou E'], ['FG', 'F ou G'], ['-', 'Non renseigné']]} />
            <Choice label="Seulement" w={6} multi value={['favoris', 'discret'].filter((k) => q.get(k))} onChange={(v: string[]) => q.put({ favoris: v.includes('favoris') ? '1' : null, discret: v.includes('discret') ? '1' : null })} options={[['favoris', 'Mes favoris'], ['discret', 'Ventes discrètes']]} />
          </>
        ) : null}
      </div>
      <div className="row small">
        <strong role="status">{count} dossier{count > 1 ? 's' : ''}</strong>
        {active.map((k) => (
          <button key={k} type="button" className="pill pill--fir" style={{ border: 0 }} onClick={() => q.put({ [k]: null })} aria-label={`Retirer le filtre ${name(k)}`}>
            {name(k)} <Icon d={I.close} size={13} />
          </button>
        ))}
        {active.length ? <B kind="ghost" sm onClick={() => q.put(Object.fromEntries(FILTERS.map((k) => [k, null])))}>Tout effacer</B> : null}
      </div>
    </section>
  )
}

const conditionDone = (d: DealRow) => (d.compromise?.conditions ?? []).every((c) => c.liftedAt)

function RefCell({ d }: { d: DealRow }) {
  const { refresh } = useAgency()
  return (
    <span className="row" style={{ flexWrap: 'nowrap' }}>
      <Photo id={d.photo} style={{ width: 54, height: 42, borderRadius: 7, flexShrink: 0 }} />
      <Link to={`/agence/ventes/${d.id}/resume`}>{d.ref}</Link>
      <button type="button" className="b b--ghost b--sm b--icon" aria-pressed={d.favorite} aria-label={`${d.favorite ? 'Retirer' : 'Ajouter'} ${d.ref} ${d.favorite ? 'des' : 'aux'} favoris`} style={{ color: d.favorite ? 'var(--cta)' : 'var(--borderStrong)' }} onClick={() => void api(`/agence/deals/${d.id}/favorite`, { method: 'POST' }).then(refresh)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill={d.favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden><path d={I.star} /></svg>
      </button>
    </span>
  )
}
const Kyc = ({ ok }: { ok: boolean }) => <Pill tone={ok ? 'green' : undefined}>{ok ? 'Conforme' : 'Conformité à faire'}</Pill>

export function Ventes() {
  const { version, me } = useAgency()
  const q = useQuery()
  const { data, error, reload } = useApi<DealRow[]>('/agence/deals', version)
  const view = (q.get('vue') || 'generale') as 'generale' | 'estimation' | 'mandat'
  const base = (data ?? []).filter((d) => view === 'generale' || (view === 'estimation' ? d.estimate : d.mandate?.signedAt))
  const found = useDealFilters(q, base)
  const { rows, nav } = usePage(sortBy(found, q, { modif: (d) => d.updatedAt, prix: (d) => d.priceCents, date: (d) => (view === 'mandat' ? d.mandate?.signedAt : d.estimate?.date), ref: (d) => d.ref }), q)
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  const seller = (d: DealRow) => <>{d.sellers.length ? d.sellers.map((s, i) => <span key={s.id}>{i ? ', ' : ''}<Link to={`/agence/clients/${s.id}`}>{s.name}</Link></span>) : <span className="muted">À ajouter</span>}</>
  const address = (d: DealRow) => <span>{d.property.kindLabel}<br /><span className="muted">{d.property.address || 'Adresse à compléter'}</span></span>
  const dates = (d: DealRow) => <span className="num">{day(d.updatedAt)}<br /><span className="muted small">créée le {day(d.createdAt)}</span></span>
  return (
    <div className="page">
      <Head title="Ventes"><B onClick={() => exportCsv(found, me)}>Exporter</B></Head>
      <Tabs label="Vues" value={view} onChange={(v) => q.put({ vue: v === 'generale' ? null : v, tri: null })} tabs={[['generale', 'Vue générale'], ['estimation', 'Estimations'], ['mandat', 'Mandats']]} />
      <DealFilters q={q} count={found.length} />
      {!data.length ? <div className="card"><Empty title="Aucune vente pour l’instant"><p className="muted">Créez votre premier dossier avec « Ajouter », en haut.</p></Empty></div> : !rows.length ? <div className="card"><Empty title="Aucun dossier ne correspond"><p className="muted">Retirez un filtre pour élargir.</p></Empty></div> : (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Liste des ventes">
          <table className="t stackable">
            <thead>
              <tr>
                <Sort k="ref" q={q}>Référence</Sort>
                {view !== 'generale' ? <Sort k="date" q={q}>{view === 'mandat' ? 'Mandat signé le' : 'Estimée le'}</Sort> : null}
                <Sort k="modif" q={q}>Modifiée</Sort>
                <th scope="col">Statut</th>
                <th scope="col">Conseiller</th>
                <th scope="col">Vendeur</th>
                <th scope="col">Bien</th>
                <Sort k="prix" q={q}>{view === 'estimation' ? 'Estimation' : 'Prix'}</Sort>
                {view === 'generale' ? <><th scope="col">Acquéreur</th><th scope="col">Compromis</th><th scope="col">Acte</th></> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id}>
                  <td><RefCell d={d} /></td>
                  {view !== 'generale' ? <td data-l={view === 'mandat' ? 'Signé le' : 'Estimée le'} className="num">{view === 'mandat' ? <span>{day(d.mandate?.signedAt)}<br /><span className="muted small">n° {d.mandate?.number}{d.mandate?.amendedAt ? `, avenant ${day(d.mandate.amendedAt)}` : ''}</span></span> : day(d.estimate?.date)}</td> : null}
                  <td data-l="Modifiée">{dates(d)}</td>
                  <td data-l="Statut"><span><StatusPill s={d.status} />{d.offMarket ? <> <Pill>Discrète</Pill></> : null}</span></td>
                  <td data-l="Conseiller">{memberName(me, d.memberId)}</td>
                  <td data-l="Vendeur"><span>{seller(d)}<br /><Kyc ok={d.kycOk} /></span></td>
                  <td data-l="Bien">{address(d)}</td>
                  <td data-l="Prix" className="r">{eur(view === 'estimation' ? d.estimate?.priceCents : d.priceCents)}</td>
                  {view === 'generale' ? (
                    <>
                      <td data-l="Acquéreur">{d.buyers.map((b) => b.name).join(', ')}</td>
                      <td data-l="Compromis" className="num">{day(d.compromise?.signedAt)}</td>
                      <td data-l="Acte" className="num">{d.deed?.signedAt ? day(d.deed.signedAt) : d.deed?.expectedAt ? <span className="muted">prévu {day(d.deed.expectedAt)}</span> : ''}</td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nav}
    </div>
  )
}

function exportCsv(rows: DealRow[], me: Parameters<typeof memberName>[0]) {
  const cell = (v: unknown) => {
    const s = String(v ?? '')
    // Un texte qui commence par = + - @ serait lu comme une formule par un tableur.
    return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
  }
  const lines = [['Référence', 'Statut', 'Conseiller', 'Vendeur', 'Type', 'Adresse', 'Surface', 'Prix', 'Acquéreur', 'Mandat', 'Compromis', 'Acte'], ...rows.map((d) => [d.ref, STATUS[d.status], memberName(me, d.memberId), d.sellers.map((s) => s.name).join(', '), d.property.kindLabel, d.property.address, d.property.surface, d.priceCents ? d.priceCents / 100 : '', d.buyers.map((s) => s.name).join(', '), day(d.mandate?.signedAt), day(d.compromise?.signedAt), day(d.deed?.signedAt)])]
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv' }))
  Object.assign(document.createElement('a'), { href: url, download: `ventes-${isoDay()}.csv` }).click()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function BienCard({ d, action }: { d: DealRow; action?: ReactNode }) {
  const p = d.property
  return (
    <div className="bien" style={{ position: 'relative' }}>
      <Link to={`/agence/ventes/${d.id}/resume`} style={{ color: 'inherit', textDecoration: 'none' }}>
        <Photo id={d.photo}><StatusPill s={d.status} /></Photo>
        <div className="bien__txt">
          <strong style={{ fontSize: 17 }} className="num">{eur(d.priceCents ?? d.estimate?.priceCents) || 'Prix à fixer'}</strong>
          <span>{[p.kindLabel, p.surface ? `${p.surface} m²` : '', p.rooms ? `${p.rooms} p.` : '', p.bedrooms ? `${p.bedrooms} ch.` : ''].filter(Boolean).join(' · ')}</span>
          <span className="muted small">{p.city || 'Adresse à compléter'} · réf. {d.ref}</span>
        </div>
      </Link>
      {action ? <div style={{ padding: '0 14px 14px' }}>{action}</div> : null}
    </div>
  )
}

export function Biens() {
  const { version, me, compose } = useAgency()
  const q = useQuery()
  const { data, error, reload } = useApi<DealRow[]>('/agence/deals', version)
  const [sel, setSel] = useState<string[]>([])
  const found = useDealFilters(q, data ?? [])
  const sorted = q.get('tri') === 'recent' ? [...found].sort((a, b) => (b.mandate?.signedAt ?? '').localeCompare(a.mandate?.signedAt ?? '')) : sortBy(found, q, { prix: (d) => d.priceCents ?? d.estimate?.priceCents, surface: (d) => d.property.surface })
  const { rows, nav } = usePage(sorted, q)
  const cards = q.get('vue') === 'cartes'
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  const toggle = (id: string) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id].slice(0, 10))
  return (
    <div className="page">
      <Head title="Biens">
        <B onClick={() => q.put({ vue: cards ? null : 'cartes' })}>{cards ? 'Voir en liste' : 'Voir en photos'}</B>
        <B to="/agence/carte"><Icon d={I.pin} /> Carte</B>
        {sel.length ? <B kind="main" onClick={() => compose({ to: [], kind: 'PROPOSAL', dealIds: sel, subject: 'Des biens pour votre recherche', body: 'Bonjour {client},\n\nVoici des biens qui peuvent vous convenir. Dites-moi lesquels vous souhaitez visiter.\n\nBien à vous,\n{conseiller}' })}>Proposer {sel.length} bien{sel.length > 1 ? 's' : ''}</B> : null}
      </Head>
      <DealFilters q={q} count={found.length} />
      {!rows.length ? <div className="card"><Empty title={data.length ? 'Aucun bien ne correspond' : 'Aucun bien pour l’instant'}><p className="muted">{data.length ? 'Retirez un filtre pour élargir.' : 'Créez une vente avec « Ajouter », en haut.'}</p></Empty></div> : cards ? <div className="biens">{rows.map((d) => <BienCard key={d.id} d={d} />)}</div> : (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Liste des biens">
          <table className="t stackable">
            <thead><tr><th scope="col"><span className="sr-only">Choisir</span></th><th scope="col">Bien</th><Sort k="prix" q={q}>Prix</Sort><Sort k="surface" q={q}>Surface</Sort><th scope="col">Adresse</th><th scope="col">Statut</th><th scope="col">Conseiller</th><th scope="col">Description</th></tr></thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id}>
                  <td><label className="check"><input type="checkbox" aria-label={`Choisir ${d.ref}`} checked={sel.includes(d.id)} onChange={() => toggle(d.id)} /></label></td>
                  <td><RefCell d={d} /></td>
                  <td data-l="Prix" className="r">{eur(d.priceCents ?? d.estimate?.priceCents)}</td>
                  <td data-l="Surface" className="num">{d.property.surface ? `${d.property.surface} m²` : ''}</td>
                  <td data-l="Adresse">{d.property.address || 'À compléter'}</td>
                  <td data-l="Statut"><StatusPill s={d.status} /></td>
                  <td data-l="Conseiller">{memberName(me, d.memberId)}</td>
                  <td data-l="Description">{[d.property.kindLabel, d.property.rooms ? `${d.property.rooms} pièce${d.property.rooms > 1 ? 's' : ''}` : '', d.property.bedrooms ? `${d.property.bedrooms} chambre${d.property.bedrooms > 1 ? 's' : ''}` : '', ...d.property.outdoors, d.property.dpe ? `DPE ${d.property.dpe}` : ''].filter(Boolean).join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nav}
    </div>
  )
}

export function Clients() {
  const { version, me, compose } = useAgency()
  const q = useQuery()
  const { data, error, reload } = useApi<ClientRow[]>('/agence/clients', version)
  const [sel, setSel] = useState<string[]>([])
  const words = plain(q.get('q')).split(/\s+/).filter(Boolean)
  const st = q.get('statut')
  const found = (data ?? []).filter((c) => words.every((w) => plain(`${c.name} ${c.email ?? ''} ${(c.phone ?? '').replace(/\s/g, '')} ${c.phone ?? ''}`).includes(w)) && inScope(q, me, c.memberId) && (!st || (st === 'anciens' ? ['Ancien vendeur', 'Propriétaire'].includes(c.status) : c.status === st)) && (!q.get('priorite') || c.priority === q.get('priorite')) && (!q.get('info') || (q.get('info') === 'investisseur' ? c.investor : q.get('info') === 'email' ? !c.email : !c.phone)))
  const { rows, nav } = usePage(sortBy(found, q, { nom: (c) => c.name, modif: (c) => c.updatedAt, cree: (c) => c.createdAt, priorite: (c) => ['Basse', 'Moyenne', 'Haute'].indexOf(c.priority) }), q)
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  const chosen = found.filter((c) => sel.includes(c.id))
  return (
    <div className="page">
      <Head title="Clients">
        {chosen.length ? <B kind="main" onClick={() => compose({ to: chosen, kind: 'PROPOSAL' })}>Écrire à {chosen.length} client{chosen.length > 1 ? 's' : ''}</B> : null}
      </Head>
      <section className="card" aria-label="Filtres">
        <div className="form">
          <Text label="Rechercher" w={4} value={q.get('q')} onChange={(v) => q.put({ q: v })} placeholder="Nom, email ou téléphone" />
          <Pick label="Statut" w={3} value={st} onChange={(v) => q.put({ statut: v })} empty="Tous" options={['Vendeur en estimation', 'Vendeur en mandat', 'Acquéreur en recherche', 'Acquéreur sous compromis', 'Acquéreur inactif', ['anciens', 'Anciens clients'], 'Contact'].map((x) => (typeof x === 'string' ? [x, x] : x) as [string, string])} />
          <Pick label="Priorité" w={2} value={q.get('priorite')} onChange={(v) => q.put({ priorite: v })} empty="Toutes" options={['Haute', 'Moyenne', 'Basse']} />
          <Pick label="Infos" w={3} value={q.get('info')} onChange={(v) => q.put({ info: v })} empty="Toutes" options={[['investisseur', 'Investisseurs'], ['email', 'Sans email'], ['tel', 'Sans téléphone']]} />
          <Scope q={q} />
        </div>
        <strong className="small" role="status">{found.length} client{found.length > 1 ? 's' : ''}</strong>
      </section>
      {!rows.length ? <div className="card"><Empty title={data.length ? 'Aucun client ne correspond' : 'Aucun client pour l’instant'}><p className="muted">{data.length ? 'Retirez un filtre pour élargir.' : 'Ajoutez un client avec « Ajouter », en haut.'}</p></Empty></div> : (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Liste des clients">
          <table className="t stackable">
            <thead><tr><th scope="col"><span className="sr-only">Choisir</span></th><Sort k="priorite" q={q}>Priorité</Sort><Sort k="nom" q={q} first="asc">Client</Sort><th scope="col">Contact</th><th scope="col">Statut</th><th scope="col">Conseiller</th><Sort k="modif" q={q}>Modifié</Sort><Sort k="cree" q={q}>Créé</Sort></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><label className="check"><input type="checkbox" aria-label={`Choisir ${c.name}`} checked={sel.includes(c.id)} onChange={() => setSel(sel.includes(c.id) ? sel.filter((x) => x !== c.id) : [...sel, c.id].slice(0, 50))} /></label></td>
                  <td data-l="Priorité"><Pill tone={c.priority === 'Haute' ? 'copper' : undefined}>{c.priority}</Pill></td>
                  <td data-l="Client"><span><Link to={`/agence/clients/${c.id}`}>{c.name}</Link>{c.investor ? <> <Pill tone="fir">Investisseur</Pill></> : null}</span></td>
                  <td data-l="Contact"><span>{c.phone ? <a href={`tel:${c.phone.replace(/\s/g, '')}`} className="num">{c.phone}</a> : null}{c.phone && c.email ? <br /> : null}{c.email ? <span className="muted small">{c.email}</span> : null}</span></td>
                  <td data-l="Statut">{c.status}</td>
                  <td data-l="Conseiller">{memberName(me, c.memberId)}</td>
                  <td data-l="Modifié" className="num">{day(c.updatedAt)}</td>
                  <td data-l="Créé" className="num">{day(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nav}
    </div>
  )
}

export function Prospects() {
  const { version, me } = useAgency()
  const q = useQuery()
  const { data, error, reload } = useApi<Array<{ id: string; memberId: string; kind: string; name: string; email: string | null; phone: string | null; source: string; status: string; updatedAt: string; createdAt: string }>>('/agence/prospects', version)
  const tab = (q.get('onglet') || 'TODO') as 'TODO' | 'CONVERTED' | 'DROPPED'
  const n = (s: string) => (data ?? []).filter((p) => p.status === s).length
  const found = (data ?? []).filter((p) => p.status === tab && plain(`${p.name} ${p.email ?? ''} ${p.phone ?? ''}`).includes(plain(q.get('q'))) && inScope(q, me, p.memberId) && (!q.get('type') || p.kind === q.get('type')) && (!q.get('source') || p.source === q.get('source')))
  const { rows, nav } = usePage(sortBy(found, q, { modif: (p) => p.updatedAt, nom: (p) => p.name }), q)
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  return (
    <div className="page">
      <Head title="Prospects" />
      <Tabs label="État" value={tab} onChange={(v) => q.put({ onglet: v })} tabs={[['TODO', `À traiter (${n('TODO')})`], ['CONVERTED', `Devenus clients (${n('CONVERTED')})`], ['DROPPED', `Sans suite (${n('DROPPED')})`]]} />
      <section className="card" aria-label="Filtres">
        <div className="form">
          <Text label="Rechercher" w={4} value={q.get('q')} onChange={(v) => q.put({ q: v })} placeholder="Nom, email ou téléphone" />
          <Pick label="Projet" w={3} value={q.get('type')} onChange={(v) => q.put({ type: v })} empty="Tous" options={[['BUYER', 'Achat'], ['SELLER', 'Vente']]} />
          <Pick label="Provenance" w={3} value={q.get('source')} onChange={(v) => q.put({ source: v })} empty="Toutes" options={[...new Set(data.map((p) => p.source))]} />
          <Scope q={q} w={2} />
        </div>
      </section>
      {!rows.length ? <div className="card"><Empty title={tab === 'TODO' ? 'Personne à rappeler' : 'Rien ici pour l’instant'}><p className="muted">Les demandes reçues depuis vos annonces arrivent ici toutes seules.</p></Empty></div> : (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Liste des prospects">
          <table className="t stackable">
            <thead><tr><Sort k="nom" q={q} first="asc">Prospect</Sort><th scope="col">Projet</th><th scope="col">Contact</th><th scope="col">Provenance</th><th scope="col">Conseiller</th><Sort k="modif" q={q}>Modifié</Sort></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td data-l="Prospect"><Link to={`/agence/prospects/${p.id}`}>{p.name}</Link></td>
                  <td data-l="Projet">{p.kind === 'SELLER' ? 'Vente' : 'Achat'}</td>
                  <td data-l="Contact"><span>{[p.phone, p.email].filter(Boolean).join(' · ')}</span></td>
                  <td data-l="Provenance">{p.source}</td>
                  <td data-l="Conseiller">{memberName(me, p.memberId)}</td>
                  <td data-l="Modifié" className="num">{day(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nav}
    </div>
  )
}

export function Compromis() {
  const { version, me } = useAgency()
  const q = useQuery()
  const { data, error, reload } = useApi<DealRow[]>('/agence/deals', version)
  const [open, setOpen] = useState<string | null>(null)
  const all = (data ?? []).filter((d) => d.compromise?.createdAt)
  const loan = (d: DealRow) => d.compromise!.conditions.find((c) => /pr[êe]t/i.test(String(c.label)))
  const found = all.filter((d) => plain(`${d.ref} ${d.property.address} ${[...d.sellers, ...d.buyers].map((p) => p.name).join(' ')}`).includes(plain(q.get('q'))) && inScope(q, me, d.memberId) && (!q.get('statut') || (q.get('statut') === 'signe' ? d.compromise!.signedAt : !d.compromise!.signedAt)) && (!q.get('info') || (q.get('info') === 'pret' ? loan(d) && !loan(d)!.liftedAt : q.get('info') === 'retard' ? d.compromise!.conditions.some((c) => !c.liftedAt && c.dueAt && c.dueAt < isoDay()) : q.get('info') === 'vendu' ? d.deed?.signedAt : d.compromise!.signedAt && conditionDone(d) && !d.deed?.signedAt)))
  const { rows, nav } = usePage(sortBy(found, q, { compromis: (d) => d.compromise?.signedAt, acte: (d) => d.deed?.signedAt ?? d.deed?.expectedAt, prix: (d) => d.priceCents }), q)
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  const cs = (c?: Json) => (!c ? <span className="muted">Aucune</span> : c.liftedAt ? <Pill tone="green">Levée le {day(c.liftedAt)}</Pill> : <Pill tone={c.dueAt && c.dueAt < isoDay() ? 'error' : 'copper'}>À lever{c.dueAt ? ` avant le ${day(c.dueAt)}` : ''}</Pill>)
  return (
    <div className="page">
      <Head title="Compromis" />
      <section className="card" aria-label="Filtres">
        <div className="form">
          <Text label="Rechercher" w={4} value={q.get('q')} onChange={(v) => q.put({ q: v })} placeholder="Référence, nom, adresse" />
          <Pick label="Statut" w={2} value={q.get('statut')} onChange={(v) => q.put({ statut: v })} empty="Tous" options={[['nonsigne', 'Non signé'], ['signe', 'Signé']]} />
          <Pick label="Suivi" w={3} value={q.get('info')} onChange={(v) => q.put({ info: v })} empty="Tout" options={[['pret', 'Prêt à obtenir'], ['retard', 'Condition en retard'], ['pret-acte', 'Prêt pour l’acte'], ['vendu', 'Acte signé']]} />
          <Scope q={q} />
        </div>
      </section>
      {!rows.length ? <div className="card"><Empty title={all.length ? 'Aucun compromis ne correspond' : 'Aucun compromis pour l’instant'}><p className="muted">{all.length ? 'Retirez un filtre pour élargir.' : 'Acceptez une offre sur une vente, puis préparez le compromis.'}</p></Empty></div> : (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Liste des compromis">
          <table className="t stackable">
            <thead><tr><th scope="col">Référence</th><th scope="col">Statut</th><th scope="col">Vendeur</th><th scope="col">Acquéreur</th><th scope="col">Conseiller</th><Sort k="compromis" q={q}>Compromis</Sort><Sort k="acte" q={q}>Acte</Sort><th scope="col">Prêt</th><th scope="col">Autres conditions</th><Sort k="prix" q={q}>Prix</Sort></tr></thead>
            <tbody>
              {rows.map((d) => {
                const others = d.compromise!.conditions.filter((c) => c !== loan(d))
                const left = others.filter((c) => !c.liftedAt).length
                return [
                  <tr key={d.id}>
                    <td><Link to={`/agence/ventes/${d.id}/compromis`}>{d.ref}</Link></td>
                    <td data-l="Statut"><Pill tone={d.compromise!.signedAt ? 'green' : 'copper'}>{d.compromise!.signedAt ? 'Signé' : 'Non signé'}</Pill></td>
                    <td data-l="Vendeur">{d.sellers.map((s) => s.name).join(', ')}</td>
                    <td data-l="Acquéreur">{d.buyers.map((s) => s.name).join(', ')}</td>
                    <td data-l="Conseiller">{memberName(me, d.memberId)}</td>
                    <td data-l="Compromis" className="num">{day(d.compromise!.signedAt)}</td>
                    <td data-l="Acte" className="num">{d.deed?.signedAt ? day(d.deed.signedAt) : d.deed?.expectedAt ? `prévu ${day(d.deed.expectedAt)}` : ''}</td>
                    <td data-l="Prêt">{cs(loan(d))}</td>
                    <td data-l="Autres">{others.length ? <B sm onClick={() => setOpen(open === d.id ? null : d.id)}>{left ? `${left} à lever` : 'Toutes levées'}</B> : <span className="muted">Aucune</span>}</td>
                    <td data-l="Prix" className="r">{eur(d.priceCents)}</td>
                  </tr>,
                  open === d.id ? (
                    <tr key={`${d.id}-c`}>
                      <td colSpan={10}>
                        <ul className="list">{others.map((c) => <li key={c.id} className="row" style={{ padding: '8px 0', justifyContent: 'space-between' }}><span>{c.label}</span>{cs(c)}</li>)}</ul>
                        <Link to={`/agence/ventes/${d.id}/conditions`}>Mettre à jour les conditions</Link>
                      </td>
                    </tr>
                  ) : null,
                ]
              })}
            </tbody>
          </table>
        </div>
      )}
      {nav}
    </div>
  )
}

// ── Accueil ──────────────────────────────────────────────────────────────────

interface HomeData {
  today: string
  counts: { estimates: number; mandates: number; offers: number; compromises: number }
  priorities: Array<{ label: string; detail: string; to: string; urgent: boolean }>
  deals: DealRow[]
  appointments: Appt[]
  offers: Array<{ id: string; amountCents: number; createdAt: string; client: string; deal: { id: string; ref: string; address: string; photo: string | null } }>
  prospects: Array<{ id: string; name: string; kind: string; source: string; createdAt: string }>
}

export function Accueil() {
  const { me, version } = useAgency()
  const { data, error, reload } = useApi<HomeData>('/agence/home', version)
  const [all, setAll] = useState(false)
  const [every, setEvery] = useState(false)
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  const first = me.member!.name.split(' ')[0]
  const deals = data.deals.filter((d) => all || d.status === 'AVAILABLE').slice(0, 6)
  const visits = data.appointments.filter((a) => a.kind === 'VISIT')
  const rdv = data.appointments.filter((a) => a.kind !== 'VISIT')
  const list = every ? data.priorities : data.priorities.slice(0, 4)
  const start = !data.deals.length
  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Bonjour{first && first !== 'Vous' ? ` ${first}` : ''}</h1>
          <span className="muted">{longDay(data.today)}</span>
        </div>
      </div>
      <dl className="band" style={{ margin: 0 }}>
        {([['Estimations', data.counts.estimates], ['Mandats', data.counts.mandates], ['Offres', data.counts.offers], ['Compromis', data.counts.compromises]] as const).map(([l, v]) => (
          <div key={l}><dt>{l} ce mois-ci</dt><dd>{v}</dd></div>
        ))}
      </dl>
      <div className="cols">
        <div className="stack" style={{ gap: 20 }}>
          <Card title="À faire en priorité" id="priorites">
            {start ? (
              <Empty title="Commencez par une vente"><p className="muted">« Ajouter », en haut, puis « Une vente ». Le bien, le vendeur, et Bailio vous guide ensuite.</p></Empty>
            ) : !list.length ? <p className="muted">Rien d’urgent. Bonne journée.</p> : (
              <ul className="list">
                {list.map((p, i) => (
                  <li key={i}>
                    <Link className="item" to={p.to}>
                      <span className="dot" style={{ background: p.urgent ? 'var(--cta)' : 'var(--ownerBorder)' }} aria-hidden />
                      <span className="grow"><strong className="t">{p.label}</strong><span className="s">{p.detail}</span></span>
                      {p.urgent ? <Pill tone="copper">Urgent</Pill> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {data.priorities.length > 4 ? <div><B sm onClick={() => setEvery(!every)}>{every ? 'Voir moins' : `Voir les ${data.priorities.length} actions`}</B></div> : null}
          </Card>
          <section className="stack">
            <div className="card__head">
              <h2 style={{ fontSize: 18.5 }}>{all ? 'Derniers dossiers' : 'Derniers biens disponibles'}</h2>
              <div className="chips">
                <button type="button" className="chip" aria-pressed={!all} onClick={() => setAll(false)}>Disponibles</button>
                <button type="button" className="chip" aria-pressed={all} onClick={() => setAll(true)}>Tous les statuts</button>
              </div>
            </div>
            {deals.length ? <div className="biens">{deals.map((d) => <BienCard key={d.id} d={d} />)}</div> : <div className="card"><p className="muted">Un bien apparaît ici une fois son mandat signé.</p></div>}
          </section>
        </div>
        <div className="stack" style={{ gap: 20 }}>
          <Card title="Mes visites" action={<Link to="/agence/agenda?type=VISIT">Tout voir</Link>}><Appts rows={visits.slice(0, 4)} none="Aucune visite prévue." /></Card>
          <Card title="Mes rendez-vous" action={<Link to="/agence/agenda">Agenda</Link>}><Appts rows={rdv.slice(0, 4)} none="Aucun rendez-vous prévu." /></Card>
          <Card title="Offres en attente">
            {data.offers.length ? <ul className="list">{data.offers.slice(0, 4).map((o) => <li key={o.id}><Link className="item" to={`/agence/ventes/${o.deal.id}/offres`}><Photo id={o.deal.photo} style={{ width: 54, height: 42, borderRadius: 7, flexShrink: 0 }} /><span className="grow"><strong className="t num">{eur(o.amountCents)}</strong><span className="s">{o.client} · réf. {o.deal.ref}</span></span></Link></li>)}</ul> : <p className="muted">Aucune offre en attente.</p>}
          </Card>
          <Card title="Derniers prospects" action={<Link to="/agence/prospects">Tout voir</Link>}>
            {data.prospects.length ? <ul className="list">{data.prospects.slice(0, 4).map((p) => <li key={p.id}><Link className="item" to={`/agence/prospects/${p.id}`}><span className="grow"><strong className="t">{p.name}</strong><span className="s">{p.kind === 'SELLER' ? 'Veut vendre' : 'Veut acheter'} · {p.source} · {day(p.createdAt)}</span></span></Link></li>)}</ul> : <p className="muted">Personne à rappeler.</p>}
          </Card>
        </div>
      </div>
    </div>
  )
}

function Appts({ rows, none }: { rows: Appt[]; none: string }) {
  if (!rows.length) return <p className="muted">{none}</p>
  return (
    <ul className="list">
      {rows.map((a) => (
        <li key={a.id}>
          <Link className="item" to={a.deal ? `/agence/ventes/${a.deal.id}/visites` : '/agence/agenda'}>
            <span className="num" style={{ width: 62, flexShrink: 0 }}><strong style={{ display: 'block' }}>{hour(a.startsAt)}</strong><span className="small muted">{day(a.startsAt).slice(0, 5)}</span></span>
            <span className="grow"><strong className="t">{a.title}</strong><span className="s">{[a.client?.name, a.deal && `réf. ${a.deal.ref}`].filter(Boolean).join(' · ')}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

// ── Agenda ───────────────────────────────────────────────────────────────────

/** Ligne d'agenda avec toutes ses actions : retour de visite, bon signé, déplacement, annulation. */
export function ApptRow({ a, showDeal = true }: { a: Appt; showDeal?: boolean }) {
  const { refresh, offer } = useAgency()
  const confirm = useConfirm()
  const pdf = usePdf()
  const toast = useToast()
  const [mode, setMode] = useState<'note' | 'sign' | 'move' | null>(null)
  const [fb, setFb] = useState<string>(a.data.feedback ?? '')
  const [interest, setInterest] = useState<string | null>(a.data.interest ?? null)
  const [sig, setSig] = useState<string | null>(null)
  const [date, setDate] = useState(isoDay(new Date(a.startsAt)))
  const [time, setTime] = useState(new Date(a.startsAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))
  const put = async (body: Json, msg: string) => {
    await api(`/agence/appointments/${a.id}`, { method: 'PUT', body })
    toast.show(msg)
    setMode(null)
    refresh()
  }
  const visit = a.kind === 'VISIT'
  return (
    <div className="stack" style={{ gap: 8, padding: '10px 0' }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <strong className="num" style={{ width: 58 }}>{hour(a.startsAt)}</strong>
        <div className="grow" style={{ minWidth: 200 }}>
          <strong style={{ display: 'block' }}>{a.title}</strong>
          <span className="small muted">
            {a.client ? <Link to={`/agence/clients/${a.client.id}`}>{a.client.name}</Link> : null}
            {a.client && a.deal && showDeal ? ' · ' : ''}
            {a.deal && showDeal ? <Link to={`/agence/ventes/${a.deal.id}/visites`}>réf. {a.deal.ref}, {a.deal.address}</Link> : null}
          </span>
          {a.data.note ? <span className="small" style={{ display: 'block' }}>{a.data.note}</span> : null}
          {a.data.feedback ? <span className="small" style={{ display: 'block' }}>Retour : {a.data.feedback}</span> : null}
        </div>
        <span className="row" style={{ gap: 6 }}>
          {a.doneAt ? <Pill tone="green">Fait</Pill> : null}
          {a.data.interest ? <Pill tone="fir">{a.data.interest}</Pill> : null}
          {a.data.signed ? <Pill tone="green">Bon signé</Pill> : null}
        </span>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <B sm onClick={() => setMode('note')}>{a.doneAt ? 'Modifier le retour' : visit ? 'Noter le retour' : 'Marquer comme fait'}</B>
        {visit ? <B sm onClick={() => pdf(`/appointments/${a.id}.pdf`)}>Bon de visite</B> : null}
        {visit && !a.data.signed ? <B sm onClick={() => setMode('sign')}>Faire signer</B> : null}
        {visit && a.doneAt && a.deal && a.client ? <B sm onClick={() => offer(a.deal!.id, a.client)}>Noter une offre</B> : null}
        {!a.doneAt ? <B sm onClick={() => setMode('move')}>Déplacer</B> : null}
        <B sm kind="ghost" onClick={async () => {
          if (!(await confirm({ title: a.doneAt ? 'Supprimer cette ligne ?' : 'Annuler ce rendez-vous ?', text: a.title, confirm: a.doneAt ? 'Supprimer' : 'Oui, annuler' }))) return
          await api(`/agence/appointments/${a.id}`, { method: 'DELETE' })
          refresh()
        }}>{a.doneAt ? 'Supprimer' : 'Annuler'}</B>
      </div>
      <Modal open={mode === 'note'} onClose={() => setMode(null)} title={visit ? 'Retour de la visite' : 'Compte rendu'} actions={<B kind="main" onClick={() => put({ done: true, feedback: fb, ...(interest ? { interest } : {}) }, 'Enregistré.')}>Enregistrer</B>}>
        {visit ? <Choice label="Intérêt du visiteur" value={interest} onChange={setInterest} options={[['Intéressé', 'Intéressé'], ['Hésite', 'Hésite'], ['Pas intéressé', 'Pas intéressé']]} /> : null}
        <Text label="Ce qu’il faut retenir" rows={4} max={3000} value={fb} onChange={setFb} hint={visit ? 'Repris, sans le nom, dans le compte rendu au vendeur.' : undefined} />
      </Modal>
      <Modal open={mode === 'sign'} onClose={() => setMode(null)} title="Bon de visite" actions={<B kind="main" disabled={!sig} onClick={async () => { await api(`/agence/appointments/${a.id}/sign`, { method: 'POST', body: { signature: sig } }); toast.show('Bon de visite signé.'); setMode(null); refresh() }}>Enregistrer la signature</B>}>
        <p>{a.client?.name} reconnaît avoir visité ce bien par l’intermédiaire de l’agence.</p>
        <SignaturePad value={sig} onChange={setSig} label="Signature du visiteur" />
      </Modal>
      <Modal open={mode === 'move'} onClose={() => setMode(null)} title="Déplacer" actions={<B kind="main" onClick={() => put({ startsAt: new Date(`${date}T${time}`).toISOString() }, 'Rendez-vous déplacé.')}>Déplacer</B>}>
        <div className="form"><Text label="Date" type="date" w={6} value={date} onChange={setDate} /><Text label="Heure" type="time" w={6} value={time} onChange={setTime} /></div>
      </Modal>
    </div>
  )
}

export function Agenda() {
  const { version, plan, me } = useAgency()
  const q = useQuery()
  const { data, error, reload } = useApi<Appt[]>('/agence/appointments', version)
  const tab = (q.get('periode') || 'venir') as 'venir' | 'passes'
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  const today = isoDay()
  const dayOf = (a: Appt) => isoDay(new Date(a.startsAt))
  const rows = data.filter((a) => (!q.get('type') || a.kind === q.get('type')) && inScope(q, me, a.memberId))
  // Un rendez-vous passé jamais clos reste devant, dans « À faire », tant que son retour n'est pas noté.
  const shown = tab === 'venir' ? rows.filter((a) => !a.doneAt) : rows.filter((a) => a.doneAt).reverse().slice(0, 100)
  const days = [...new Set(shown.map(dayOf))]
  return (
    <div className="page">
      <Head title="Agenda"><B kind="main" onClick={() => plan({ kind: q.get('type') || 'VISIT' })}><Icon d={I.plus} /> Planifier</B></Head>
      <Tabs label="Période" value={tab} onChange={(v) => q.put({ periode: v })} tabs={[['venir', 'À faire'], ['passes', 'Faits']]} />
      <div className="form">
        <Choice label="Afficher" w={9} value={q.get('type') || null} onChange={(v) => q.put({ type: v })} options={Object.entries(APPT)} />
        <Scope q={q} />
      </div>
      <Card>
        {!days.length ? <Empty title={tab === 'venir' ? 'Rien de prévu' : 'Rien de fait pour l’instant'} /> : days.map((d) => (
          <div className="day" key={d}>
            <h2 style={{ fontSize: 15.5 }}>{d === today ? 'Aujourd’hui' : longDay(d)}{tab === 'venir' && d < today ? <><br /><Pill tone="copper">À clore</Pill></> : null}</h2>
            <div>{shown.filter((a) => dayOf(a) === d).map((a) => <ApptRow key={a.id} a={a} />)}</div>
          </div>
        ))}
      </Card>
    </div>
  )
}

// ── Statistiques ─────────────────────────────────────────────────────────────

interface Stats { estimates: number; mandates: number; compromises: number; sales: number; signedFeesHtCents: number; soldFeesHtCents: number; payCents: number | null; mandateRate: number | null; saleRate: number | null; avgDays: number | null; months: Array<{ month: string; signedCents: number; soldCents: number }> }

export function Statistiques() {
  const { me, version } = useAgency()
  const q = useQuery()
  const y = new Date().getFullYear()
  const from = q.get('du') || `${y}-01-01`
  const to = q.get('au') || `${y}-12-31`
  const who = q.get('conseiller') === 'moi' ? me.member!.id : q.get('conseiller')
  const { data, error, reload } = useApi<{ stats: Stats; members: Array<{ id: string; name: string; stats: Stats }> }>(`/agence/stats?from=${from}&to=${to}${who ? `&member=${who}` : ''}`, version)
  const period = (a: string, b: string) => q.put({ du: a, au: b })
  const m = new Date().getMonth()
  const quarter = Math.floor(m / 3) * 3
  const s = data?.stats
  const top = Math.max(1, ...(s?.months ?? []).flatMap((x) => [x.signedCents, x.soldCents]))
  const steps: Array<[string, number]> = s ? [['Estimations', s.estimates], ['Mandats', s.mandates], ['Compromis', s.compromises], ['Ventes', s.sales]] : []
  const topStep = Math.max(1, ...steps.map(([, v]) => v))
  return (
    <div className="page">
      <Head title="Statistiques" />
      <section className="card" aria-label="Période">
        <div className="form">
          <Text label="Du" type="date" w={3} half value={from} onChange={(v) => v && q.put({ du: v })} />
          <Text label="Au" type="date" w={3} half value={to} onChange={(v) => v && q.put({ au: v })} />
          <Scope q={q} />
          <div className="chips" style={{ '--w': 12 } as React.CSSProperties}>
            <button type="button" className="chip" onClick={() => period(isoDay(new Date(y, m, 1)), isoDay(new Date(y, m + 1, 0)))}>Ce mois-ci</button>
            <button type="button" className="chip" onClick={() => period(isoDay(new Date(y, quarter, 1)), isoDay(new Date(y, quarter + 3, 0)))}>Ce trimestre</button>
            <button type="button" className="chip" onClick={() => period(`${y}-01-01`, `${y}-12-31`)}>Cette année</button>
            <button type="button" className="chip" onClick={() => period(`${y - 1}-01-01`, `${y - 1}-12-31`)}>L’an dernier</button>
          </div>
        </div>
      </section>
      {error ? <Note tone="warn" title="Les statistiques ne se chargent pas">{error} <B sm onClick={reload}>Réessayer</B></Note> : null}
      {!s ? (error ? null : <Loader />) : (
        <>
          <dl className="band" style={{ margin: 0 }}>
            <div><dt>Honoraires signés HT</dt><dd>{eur(s.signedFeesHtCents)}</dd></div>
            <div><dt>Honoraires des ventes HT</dt><dd>{eur(s.soldFeesHtCents)}</dd></div>
            <div><dt>{who && s.payCents !== null ? 'Rémunération' : 'Ventes'}</dt><dd>{who && s.payCents !== null ? eur(s.payCents) : s.sales}</dd></div>
            <div><dt>Du mandat au compromis</dt><dd>{s.avgDays === null ? '–' : `${s.avgDays} j`}</dd></div>
          </dl>
          <div className="cols">
            <Card title="Honoraires hors taxes, mois par mois">
              <div className="row"><span className="key"><i />Compromis signés</span><span className="key"><i className="sold" />Actes signés</span></div>
              <div className="bars" aria-hidden>
                {s.months.map((x) => <div key={x.month} title={`${x.month} : ${eur(x.signedCents)} signés, ${eur(x.soldCents)} en actes`}><i style={{ height: `${(x.signedCents / top) * 100}%` }} /><i className="sold" style={{ height: `${(x.soldCents / top) * 100}%` }} /></div>)}
              </div>
              <div className="barlabels" aria-hidden>{s.months.map((x) => <span key={x.month}>{new Date(`${x.month}-15`).toLocaleDateString('fr-FR', { month: s.months.length > 8 ? 'narrow' : 'short' })}</span>)}</div>
              <details>
                <summary>Voir les montants</summary>
                <table className="t"><thead><tr><th scope="col">Mois</th><th scope="col">Compromis</th><th scope="col">Actes</th></tr></thead><tbody>{s.months.map((x) => <tr key={x.month}><td>{new Date(`${x.month}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</td><td className="num">{eur(x.signedCents)}</td><td className="num">{eur(x.soldCents)}</td></tr>)}</tbody></table>
              </details>
            </Card>
            <Card title="De l’estimation à la vente">
              {steps.map(([l, v]) => <div key={l}><div className="row" style={{ justifyContent: 'space-between' }}><span>{l}</span><strong className="num">{v}</strong></div><div style={{ height: 10, borderRadius: 5, background: 'var(--sky)', marginTop: 4 }}><div style={{ height: 10, borderRadius: 5, width: `${(v / topStep) * 100}%`, background: 'var(--owner)' }} /></div></div>)}
              <p className="small muted">{s.mandateRate !== null ? `${s.mandateRate} mandats pour 100 estimations. ` : ''}{s.saleRate !== null ? `${s.saleRate} compromis pour 100 mandats.` : ''}</p>
            </Card>
          </div>
          <Card title="Par conseiller" flush>
            <div className="tablewrap" style={{ border: 0 }} tabIndex={0} role="region" aria-label="Résultats par conseiller">
              <table className="t stackable">
                <thead><tr><th scope="col">Conseiller</th><th scope="col">Estimations</th><th scope="col">Mandats</th><th scope="col">Compromis</th><th scope="col">Ventes</th><th scope="col">Honoraires HT</th><th scope="col">Rémunération</th></tr></thead>
                <tbody>{data.members.map((x) => <tr key={x.id}><td data-l="Conseiller"><strong>{x.name}</strong></td><td data-l="Estimations" className="num">{x.stats.estimates}</td><td data-l="Mandats" className="num">{x.stats.mandates}</td><td data-l="Compromis" className="num">{x.stats.compromises}</td><td data-l="Ventes" className="num">{x.stats.sales}</td><td data-l="Honoraires" className="num">{eur(x.stats.soldFeesHtCents)}</td><td data-l="Rémunération" className="num">{x.stats.payCents === null ? 'Réservée' : eur(x.stats.payCents)}</td></tr>)}</tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

// ── Carte du stock ───────────────────────────────────────────────────────────

const T = 256
const project = (lat: number, lon: number, z: number) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return { x: ((lon + 180) / 360) * T * 2 ** z, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * T * 2 ** z }
}
const tileCache = new Map<string, Promise<string>>()
function Tile({ z, x, y, left, top }: { z: number; x: number; y: number; left: number; top: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let on = true
    const k = `${z}/${x}/${y}`
    if (!tileCache.has(k)) tileCache.set(k, pdfUrl(`/agence/tiles/${k}`))
    tileCache.get(k)!.then((u) => on && setSrc(u)).catch(() => tileCache.delete(k))
    return () => void (on = false)
  }, [z, x, y])
  return src ? <img src={src} alt="" draggable={false} style={{ left, top }} /> : null
}

export function Carte() {
  const { version } = useAgency()
  const q = useQuery()
  const nav = useNavigate()
  const { data, error, reload } = useApi<DealRow[]>('/agence/deals', version)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const found = useDealFilters(q, data ?? [])
  const pins = found.filter((d) => d.property.lat !== null && d.property.lon !== null)
  const [view, setView] = useState<{ x: number; y: number; z: number } | null>(null)
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null)
  const ready = Boolean(data)
  useEffect(() => {
    if (!box.current) return
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    o.observe(box.current)
    return () => o.disconnect()
  }, [ready])
  // Cadrage sur tous les biens affichés. Centre gardé en position du monde (0 à 1), valable à tous les zooms.
  const key = pins.map((p) => p.id).join()
  useEffect(() => {
    if (!size.w) return
    if (!pins.length) return setView({ ...(() => { const p = project(46.6, 2.4, 0); return { x: p.x / T, y: p.y / T } })(), z: 6 })
    const pts = pins.map((p) => project(p.property.lat!, p.property.lon!, 0))
    const [x0, x1, y0, y1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))]
    const z = Math.max(5, Math.min(16, Math.floor(Math.log2(Math.min(size.w / Math.max(x1 - x0, 1e-9), size.h / Math.max(y1 - y0, 1e-9)) * 0.75))))
    setView({ x: (x0 + x1) / 2 / T, y: (y0 + y1) / 2 / T, z })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size.w > 0])
  if (error && !data) return <LoadError message={error} retry={reload} />
  if (!data) return <Loader />
  const world = view ? T * 2 ** view.z : 0
  const left = view ? view.x * world - size.w / 2 : 0
  const top = view ? view.y * world - size.h / 2 : 0
  const tiles = []
  if (view && size.w) for (let x = Math.floor(left / T); x * T < left + size.w; x++) for (let y = Math.floor(top / T); y * T < top + size.h; y++) if (x >= 0 && y >= 0 && x < 2 ** view.z && y < 2 ** view.z) tiles.push(<Tile key={`${view.z}/${x}/${y}`} z={view.z} x={x} y={y} left={x * T - left} top={y * T - top} />)
  const zoom = (d: number) => setView((v) => v && { ...v, z: Math.max(5, Math.min(18, v.z + d)) })
  const move = (dx: number, dy: number) => setView((v) => v && { ...v, x: v.x + dx / world, y: v.y + dy / world })
  return (
    <div className="page">
      <Head title="Carte du stock"><B to="/agence/biens">Voir la liste</B></Head>
      <DealFilters q={q} count={found.length} />
      {found.length > pins.length ? <Note>{found.length - pins.length} bien{found.length - pins.length > 1 ? 's' : ''} sans position : choisissez l’adresse dans la liste proposée pour {found.length - pins.length > 1 ? 'les' : 'le'} placer.</Note> : null}
      <div
        ref={box}
        className="map"
        role="application"
        tabIndex={0}
        aria-label="Carte des biens. Flèches pour se déplacer, plus et moins pour zoomer."
        onKeyDown={(e) => {
          const k = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -90], ArrowDown: [0, 90] }[e.key]
          if (k) (e.preventDefault(), move(k[0], k[1]))
          if (e.key === '+') zoom(1)
          if (e.key === '-') zoom(-1)
        }}
        onPointerDown={(e) => {
          if ((e.target as Element).closest('a, button') || !view) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }
        }}
        onPointerMove={(e) => drag.current && setView((v) => v && { ...v, x: drag.current!.vx - (e.clientX - drag.current!.x) / world, y: drag.current!.vy - (e.clientY - drag.current!.y) / world })}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {tiles}
        {view ? pins.map((d) => {
          const p = project(d.property.lat!, d.property.lon!, view.z)
          return <a key={d.id} className="map__pin num" href={`/agence/ventes/${d.id}/resume`} onClick={(e) => (e.preventDefault(), nav(`/agence/ventes/${d.id}/resume`))} style={{ left: p.x - left, top: p.y - top }} aria-label={`${d.ref}, ${d.property.kindLabel}, ${d.property.address}`}>{eur(d.priceCents ?? d.estimate?.priceCents) || d.ref}</a>
        }) : null}
        <div className="map__zoom"><B icon label="Zoomer" onClick={() => zoom(1)}>+</B><B icon label="Dézoomer" onClick={() => zoom(-1)}>−</B></div>
        <span className="small" style={{ position: 'absolute', right: 6, bottom: 4, background: 'var(--surface)', padding: '1px 6px', borderRadius: 5 }}>© IGN</span>
      </div>
    </div>
  )
}
