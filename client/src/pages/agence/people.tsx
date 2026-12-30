import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader, LoadError, Modal, useConfirm, useToast } from '../../components/kit'
import { api } from '../../lib/api'
import { CLIENT, CLIENT_MORE, SEARCH } from './fields'
import { ApptRow, BienCard, StatusPill, useQuery } from './lists'
import { DealPick, FormModal, monthly, useAgency } from './shell'
import { KINDS, type Appt, type ClientFull, type DealRow, type EventRow, type FileRow, type Json, type MessageRow, type Offer } from './types'
import { B, Card, Empty, Form, Head, Icon, I, Note, Num, Pick, Pill, Text, Upload, day, eur, uid, useApi, useAuto, usePdf } from './ui'

/** Fiche client et fiche prospect. */

interface ClientPage extends ClientFull {
  status: string
  selling: DealRow[]; buying: DealRow[]; cart: DealRow[]; suggestions: DealRow[]
  visits: Appt[]
  offers: Array<Pick2<Offer> & { deal: { id: string; ref: string; address: string } | null }>
  events: EventRow[]; messages: MessageRow[]; files: FileRow[]
}
type Pick2<T extends Offer> = Omit<T, 'client' | 'data'>

const MENU: Array<[string, Array<[string, string]>]> = [
  ['La fiche', [['resume', 'Vue d’ensemble'], ['infos', 'Informations'], ['pret', 'Demandes de prêt'], ['documents', 'Documents'], ['historique', 'Historique']]],
  ['Il vend', [['ventes', 'Ses ventes']]],
  ['Il achète', [['recherches', 'Recherches'], ['panier', 'Sélection'], ['visites', 'Visites'], ['offres', 'Offres']]],
]

export const OFFER_STATUS: Record<string, [string, 'green' | 'copper' | undefined]> = { PENDING: ['En attente', 'copper'], ACCEPTED: ['Acceptée', 'green'], REFUSED: ['Refusée', undefined], WITHDRAWN: ['Retirée', undefined] }

export function SideMenu({ groups, value, onPick, label }: { groups: Array<[string, Array<[string, string, boolean?]>]>; value: string; onPick: (v: string) => void; label: string }) {
  return (
    <>
      <nav className="deal__menu" aria-label={label}>
        {groups.map(([g, items]) => (
          <div key={g}>
            <h2>{g}</h2>
            {items.map(([k, l, done]) => (
              <a key={k} href={`#${k}`} aria-current={k === value ? 'page' : undefined} onClick={(e) => (e.preventDefault(), onPick(k))}>
                {l}
                {done ? <span className="dot" role="img" aria-label="fait" /> : null}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <div className="deal__pick field">
        <label htmlFor="rubrique">Rubrique</label>
        <select id="rubrique" className="in" value={value} onChange={(e) => onPick(e.target.value)}>
          {groups.map(([g, items]) => (
            <optgroup key={g} label={g}>
              {items.map(([k, l, done]) => <option key={k} value={k}>{l}{done ? ' ✓' : ''}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
    </>
  )
}

export function DealList({ rows, none }: { rows: DealRow[]; none: ReactNode }) {
  if (!rows.length) return <p className="muted">{none}</p>
  return (
    <ul className="list">
      {rows.map((d) => (
        <li key={d.id}>
          <Link className="item" to={`/agence/ventes/${d.id}/resume`}>
            <span className="grow"><strong className="t">{d.ref}, {d.property.kindLabel.toLowerCase()}</strong><span className="s">{d.property.address || 'Adresse à compléter'}</span></span>
            <strong className="num">{eur(d.priceCents ?? d.estimate?.priceCents)}</strong>
            <StatusPill s={d.status} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
export const History = ({ rows }: { rows: EventRow[] }) =>
  rows.length ? (
    <ul className="list">
      {rows.map((e) => (
        <li key={e.id} className="row" style={{ padding: '9px 0', alignItems: 'baseline' }}>
          <span className="num small muted" style={{ width: 128 }}>{new Date(e.createdAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
          <span className="grow">{e.action}</span>
          <span className="small muted">{e.actor}</span>
        </li>
      ))}
    </ul>
  ) : <p className="muted">Rien pour l’instant.</p>
export const Messages = ({ rows }: { rows: MessageRow[] }) =>
  rows.length ? (
    <ul className="list">
      {rows.map((m) => (
        <li key={m.id} className="row" style={{ padding: '9px 0', alignItems: 'baseline' }}>
          <span className="num small muted" style={{ width: 84 }}>{day(m.sentAt)}</span>
          <span className="grow"><strong>{m.subject}</strong><br /><span className="small muted">{m.to}</span></span>
          <Pill>{m.method === 'SMS' ? 'SMS' : m.kind === 'PROPOSAL' ? 'Proposition' : m.kind === 'REPORT' ? 'Compte rendu' : m.kind === 'DOCUMENT' ? 'Document' : 'Email'}</Pill>
        </li>
      ))}
    </ul>
  ) : <p className="muted">Aucun message envoyé.</p>

export function Files({ rows, category, dealId, clientId, label }: { rows: FileRow[]; category: string; dealId?: string; clientId?: string; label?: string }) {
  const { refresh } = useAgency()
  const pdf = usePdf()
  const confirm = useConfirm()
  const list = rows.filter((f) => f.category === category)
  return (
    <>
      {list.length ? (
        <ul className="list">
          {list.map((f) => (
            <li key={f.id} className="item">
              <Icon d={I.doc} />
              <span className="grow"><strong className="t">{f.name}</strong><span className="s">{day(f.createdAt)} · {Math.max(1, Math.round(f.sizeBytes / 1024))} Ko</span></span>
              <B sm onClick={() => pdf(`/files/${f.id}`)}>Ouvrir</B>
              <B sm icon kind="ghost" label={`Supprimer ${f.name}`} onClick={async () => {
                if (!(await confirm({ title: 'Supprimer ce fichier ?', text: `${f.name}. Il ne pourra pas être récupéré.`, confirm: 'Supprimer' }))) return
                await api(`/agence/files/${f.id}`, { method: 'DELETE' })
                refresh()
              }}><Icon d={I.trash} /></B>
            </li>
          ))}
        </ul>
      ) : <p className="muted">Aucun document ici.</p>}
      <div><Upload category={category} dealId={dealId} clientId={clientId} onDone={refresh} label={label ?? 'Ajouter un document'} /></div>
    </>
  )
}

const flat = (c: ClientFull): Json => ({ ...c.data, email: c.email ?? '', phone: c.phone ?? '' })
/** Informations d'un client : aussi montrées dans le dossier de vente (vendeur, acquéreur). */
export function ClientInfo({ c }: { c: ClientFull }) {
  const { refresh } = useAgency()
  const a = useAuto(flat(c), async (v) => {
    const { email, phone, searches, cart, loans, notes, ...data } = v
    await api(`/agence/clients/${c.id}`, { method: 'PUT', body: { email: email ?? '', phone: phone ?? '', data } })
  }, refresh)
  return (
    <>
      <Form value={a.value} onChange={a.change} fields={[...CLIENT, { k: 'phone', l: 'Téléphone', t: 'tel', w: 6 }, { k: 'email', l: 'Email', t: 'email', w: 6 }, ...CLIENT_MORE]} />
      {a.status}
    </>
  )
}

export function Client() {
  const { id = '' } = useParams()
  const { version, refresh, compose, plan, sms, offer, me } = useAgency()
  const nav = useNavigate()
  const q = useQuery()
  const confirm = useConfirm()
  const toast = useToast()
  const { data: c, error, reload } = useApi<ClientPage>(`/agence/clients/${id}`, version)
  const [note, setNote] = useState('')
  const tab = q.get('onglet') || 'resume'
  if (error && !c) return <LoadError message={error} retry={reload} />
  if (!c) return <Loader />
  const ref = { id: c.id, name: c.name }
  const list = async (k: string, value: unknown[]) => {
    await api(`/agence/clients/${id}/${k}`, { method: 'PUT', body: { value } })
    refresh()
  }
  const cart = (c.data.cart ?? []) as string[]
  const notes = (c.data.notes ?? []) as Json[]
  const go = (v: string) => q.put({ onglet: v })
  const page: Record<string, () => ReactNode> = {
    resume: () => (
      <div className="cols">
        <div className="stack" style={{ gap: 20 }}>
          {c.selling.length ? <Card title="Il vend"><DealList rows={c.selling} none="" /></Card> : null}
          {c.buying.length ? <Card title="Il achète"><DealList rows={c.buying} none="" /></Card> : null}
          {c.suggestions.length ? <Card title={`${c.suggestions.length} bien${c.suggestions.length > 1 ? 's' : ''} pour lui`} action={<B sm onClick={() => go('panier')}>Voir</B>}><DealList rows={c.suggestions.slice(0, 3)} none="" /></Card> : null}
          {!c.selling.length && !c.buying.length && !c.suggestions.length ? <Card><Empty title="Que veut-il faire ?"><p className="muted">Notez sa recherche pour lui proposer des biens, ou créez sa vente.</p><div className="row"><B onClick={() => go('recherches')}>Il achète</B><B onClick={() => go('ventes')}>Il vend</B></div></Empty></Card> : null}
        </div>
        <Card title="Commentaires">
          <Text label="Ajouter un commentaire" rows={2} value={note} onChange={setNote} max={2000} />
          <div><B sm disabled={!note.trim()} onClick={async () => { await list('notes', [{ id: uid(), text: note.trim(), by: me.member!.name, at: new Date().toISOString() }, ...notes].slice(0, 100)); setNote('') }}>Ajouter</B></div>
          <ul className="list">{notes.map((n) => <li key={n.id} style={{ padding: '9px 0' }}><span className="small muted">{day(n.at)}, {n.by}</span><p style={{ whiteSpace: 'pre-line' }}>{n.text}</p></li>)}</ul>
        </Card>
      </div>
    ),
    infos: () => (
      <Card title="Informations">
        <ClientInfo key={c.id} c={c} />
        <div><B kind="danger" sm onClick={async () => {
          if (!(await confirm({ title: `Supprimer ${c.name} ?`, text: 'Sa fiche, ses rendez-vous, ses documents et ses messages sont effacés pour de bon.', confirm: 'Supprimer' }))) return
          await api(`/agence/clients/${id}`, { method: 'DELETE' })
          toast.show('Fiche supprimée.')
          refresh()
          nav('/agence/clients')
        }}>Supprimer la fiche</B></div>
      </Card>
    ),
    pret: () => <Loans c={c} save={(v) => list('loans', v)} />,
    documents: () => <Card title="Documents"><Files rows={c.files} category="CLIENT" clientId={c.id} /></Card>,
    historique: () => <><Card title="Messages envoyés"><Messages rows={c.messages} /></Card><Card title="Historique de la fiche"><History rows={c.events} /></Card></>,
    ventes: () => (
      <>
        <Card title="Ventes en cours" action={<NewSale clientId={c.id} />}><DealList rows={c.selling.filter((d) => !['SOLD', 'CLOSED'].includes(d.status))} none="Aucune vente en cours." /></Card>
        <Card title="Historique"><DealList rows={c.selling.filter((d) => ['SOLD', 'CLOSED'].includes(d.status))} none="Aucune vente terminée." /></Card>
      </>
    ),
    recherches: () => <Searches c={c} save={(v) => list('searches', v)} />,
    panier: () => <Cart c={c} save={(v) => list('cart', v)} send={(ids) => compose({ to: [ref], kind: 'PROPOSAL', dealIds: ids, subject: 'Des biens pour votre recherche', body: 'Bonjour {client},\n\nVoici des biens qui peuvent vous convenir. Dites-moi lesquels vous souhaitez visiter.\n\nBien à vous,\n{conseiller}' })} cart={cart} />,
    visites: () => <Card title="Visites" action={<B sm onClick={() => plan({ kind: 'VISIT', client: ref })}>Planifier</B>}>{c.visits.length ? c.visits.map((a) => <ApptRow key={a.id} a={a} />) : <p className="muted">Aucun rendez-vous avec ce client.</p>}</Card>,
    offres: () => (
      <Card title="Offres déposées" action={<OfferFor onPick={(d) => offer(d, ref)} />}>
        {c.offers.length ? <ul className="list">{c.offers.map((o) => <li key={o.id}><Link className="item" to={`/agence/ventes/${o.deal?.id}/offres`}><span className="grow"><strong className="t num">{eur(o.amountCents)}</strong><span className="s">réf. {o.deal?.ref}, {o.deal?.address} · {day(o.createdAt)}</span></span><Pill tone={OFFER_STATUS[o.status][1]}>{OFFER_STATUS[o.status][0]}</Pill></Link></li>)}</ul> : <p className="muted">Aucune offre déposée.</p>}
      </Card>
    ),
  }
  return (
    <div className="page">
      <Head title={c.name}>
        {c.phone ? <B href={`tel:${c.phone.replace(/\s/g, '')}`}><Icon d={I.phone} /> {c.phone}</B> : null}
        <B disabled={!c.email} title={c.email ? undefined : 'Ajoutez son email'} onClick={() => compose({ to: [ref] })}><Icon d={I.mail} /> Écrire</B>
        <B disabled={!c.phone} onClick={() => sms(c)}><Icon d={I.sms} /> SMS</B>
        <B onClick={() => plan({ kind: 'MEETING', client: ref })}><Icon d={I.cal} /> Rendez-vous</B>
      </Head>
      <div className="row"><Pill tone="fir">{c.status}</Pill>{c.data.priority === 'Haute' ? <Pill tone="copper">Priorité haute</Pill> : null}{c.data.investor ? <Pill>Investisseur</Pill> : null}{c.data.consent?.communications === false ? <Pill tone="error">Ne pas démarcher</Pill> : null}</div>
      <div className="deal">
        <SideMenu label="Fiche client" groups={MENU} value={tab} onPick={go} />
        <div className="stack" style={{ gap: 20, minWidth: 0 }}>{(page[tab] ?? page.resume)()}</div>
      </div>
    </div>
  )
}

function NewSale({ clientId }: { clientId: string }) {
  const nav = useNavigate()
  const { refresh } = useAgency()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('APARTMENT')
  return (
    <>
      <B sm onClick={() => setOpen(true)}><Icon d={I.plus} size={16} /> Créer une vente</B>
      {open ? <FormModal title="Créer sa vente" close={() => setOpen(false)} action="Créer le dossier" submit={async () => {
        const d = await api<{ id: string }>('/agence/deals', { method: 'POST', body: { kind, sellerId: clientId } })
        refresh()
        nav(`/agence/ventes/${d.id}/bien`)
      }}><Pick label="Type de bien" empty={null} value={kind} onChange={setKind} options={KINDS} /></FormModal> : null}
    </>
  )
}
function OfferFor({ onPick }: { onPick: (dealId: string) => void }) {
  const [open, setOpen] = useState(false)
  const [d, setD] = useState('')
  return (
    <>
      <B sm onClick={() => setOpen(true)}>Noter une offre</B>
      {open ? <FormModal title="Sur quel bien ?" close={() => setOpen(false)} action="Continuer" disabled={!d} submit={async () => (setOpen(false), onPick(d))}><DealPick label="Bien disponible" value={d} onChange={setD} only={(x) => x.status === 'AVAILABLE'} /></FormModal> : null}
    </>
  )
}

const searchText = (s: Json) => [((s.kinds ?? []) as string[]).map((k) => KINDS.find(([v]) => v === k)?.[1]).join(', '), s.budgetMaxCents ? `jusqu’à ${eur(s.budgetMaxCents)}` : '', s.surfaceMin ? `dès ${s.surfaceMin} m²` : '', s.roomsMin ? `${s.roomsMin} pièces et plus` : '', s.places, s.outdoor ? 'avec extérieur' : '', s.parking ? 'avec stationnement' : ''].filter(Boolean).join(' · ') || 'Aucun critère'

function Searches({ c, save }: { c: ClientPage; save: (v: Json[]) => Promise<void> }) {
  const [edit, setEdit] = useState<Json | null>(null)
  const rows = (c.data.searches ?? []) as Json[]
  return (
    <Card title="Ce qu’il cherche" action={<B sm onClick={() => setEdit({ id: uid(), label: 'Résidence principale', active: true, kinds: [] })}><Icon d={I.plus} size={16} /> Nouvelle recherche</B>}>
      {rows.length ? (
        <ul className="list">{rows.map((s) => (
          <li key={s.id} className="item" style={{ flexWrap: 'wrap' }}>
            <span className="grow" style={{ minWidth: 200 }}><strong className="t">{s.label || 'Recherche'}</strong><span className="s">{searchText(s)}</span></span>
            <Pill tone={s.active === false ? undefined : 'green'}>{s.active === false ? 'En pause' : 'Active'}</Pill>
            <B sm onClick={() => setEdit(s)}>Modifier</B>
            <B sm onClick={() => save(rows.map((x) => (x.id === s.id ? { ...x, active: x.active === false } : x)))}>{s.active === false ? 'Reprendre' : 'Mettre en pause'}</B>
            <B sm icon kind="ghost" label={`Supprimer ${s.label}`} onClick={() => save(rows.filter((x) => x.id !== s.id))}><Icon d={I.trash} /></B>
          </li>
        ))}</ul>
      ) : <Empty title="Aucune recherche notée"><p className="muted">Avec ses critères, Bailio repère les biens qui lui vont.</p></Empty>}
      {edit ? <FormModal title="Sa recherche" width={680} close={() => setEdit(null)} action="Enregistrer" submit={async () => { await save(rows.some((x) => x.id === edit.id) ? rows.map((x) => (x.id === edit.id ? edit : x)) : [...rows, edit]); setEdit(null) }}><Form fields={SEARCH} value={edit} onChange={setEdit} /></FormModal> : null}
    </Card>
  )
}

function Cart({ c, cart, save, send }: { c: ClientPage; cart: string[]; save: (v: string[]) => Promise<void>; send: (ids: string[]) => void }) {
  const [add, setAdd] = useState('')
  return (
    <>
      <Card title="Sélection de biens" action={<B kind="main" sm disabled={!cart.length} onClick={() => send(cart.slice(0, 10))}><Icon d={I.mail} size={16} /> Envoyer la sélection</B>}>
        {c.cart.length ? <div className="biens">{c.cart.map((d) => <BienCard key={d.id} d={d} action={<B sm onClick={() => save(cart.filter((x) => x !== d.id))}>Retirer</B>} />)}</div> : <p className="muted">Aucun bien dans sa sélection.</p>}
        <div className="form">
          <DealPick label="Ajouter un bien" value={add} onChange={(v) => { setAdd(''); if (v && !cart.includes(v)) void save([...cart, v]) }} only={(d) => ['AVAILABLE', 'OFFER'].includes(d.status) && !cart.includes(d.id)} />
        </div>
      </Card>
      <Card title="Biens qui correspondent à sa recherche">
        {c.suggestions.length ? <div className="biens">{c.suggestions.map((d) => <BienCard key={d.id} d={d} action={<B sm onClick={() => save([...cart, d.id])}>Ajouter à la sélection</B>} />)}</div> : <p className="muted">{(c.data.searches ?? []).length ? 'Aucun autre bien disponible ne correspond.' : 'Notez d’abord sa recherche.'}</p>}
      </Card>
    </>
  )
}

const LOAN_STATUS = ['À monter', 'Envoyée à la banque', 'Accord de principe', 'Offre reçue', 'Refusée']
function Loans({ c, save }: { c: ClientPage; save: (v: Json[]) => Promise<void> }) {
  const [edit, setEdit] = useState<Json | null>(null)
  const rows = (c.data.loans ?? []) as Json[]
  const pay = (l: Json) => monthly(l.amountCents ?? 0, l.rate ?? 0, (l.years ?? 0) * 12)
  const set = (k: string) => (v: unknown) => setEdit({ ...edit, [k]: v })
  const debt = edit?.incomeCents ? Math.round(((pay(edit) + (edit.chargesCents ?? 0)) / edit.incomeCents) * 100) : null
  return (
    <Card title="Demandes de prêt" action={<B sm onClick={() => setEdit({ id: uid(), status: LOAN_STATUS[0], years: 20, rate: null, at: new Date().toISOString() })}><Icon d={I.plus} size={16} /> Nouvelle demande</B>}>
      {rows.length ? <ul className="list">{rows.map((l) => <li key={l.id} className="item"><span className="grow"><strong className="t num">{eur(l.amountCents)} sur {l.years} ans</strong><span className="s">{[l.bank, l.rate ? `${String(l.rate).replace('.', ',')} %, ${eur(pay(l))} par mois hors assurance` : '', day(l.at)].filter(Boolean).join(' · ')}</span></span><Pill tone={l.status === 'Offre reçue' ? 'green' : undefined}>{l.status}</Pill><B sm onClick={() => setEdit(l)}>Modifier</B></li>)}</ul> : <p className="muted">Aucune demande.</p>}
      {edit ? (
        <FormModal title="Demande de prêt" width={640} close={() => setEdit(null)} action="Enregistrer" submit={async () => { await save(rows.some((x) => x.id === edit.id) ? rows.map((x) => (x.id === edit.id ? edit : x)) : [edit, ...rows]); setEdit(null) }}>
          <div className="form">
            <Num label="Montant" money w={4} value={edit.amountCents} onChange={set('amountCents')} />
            <Num label="Durée" suffix="ans" w={4} value={edit.years} onChange={set('years')} />
            <Num label="Taux" suffix="%" w={4} value={edit.rate} onChange={set('rate')} />
            <Num label="Apport" money w={4} value={edit.downCents} onChange={set('downCents')} />
            <Num label="Revenus par mois" money w={4} value={edit.incomeCents} onChange={set('incomeCents')} />
            <Num label="Crédits en cours" money w={4} value={edit.chargesCents} onChange={set('chargesCents')} hint="Par mois" />
            <Text label="Banque ou courtier" w={6} value={edit.bank} onChange={set('bank')} />
            <Pick label="Avancement" w={6} empty={null} value={edit.status} onChange={set('status')} options={LOAN_STATUS} />
          </div>
          {edit.amountCents && edit.rate ? <Note title={`${eur(pay(edit))} par mois, hors assurance`}>{debt !== null ? `Soit ${debt} % des revenus, crédits en cours compris. ` : ''}Estimation, la banque décide.</Note> : null}
          {rows.some((x) => x.id === edit.id) ? <div><B sm kind="danger" onClick={async () => { await save(rows.filter((x) => x.id !== edit.id)); setEdit(null) }}>Supprimer la demande</B></div> : null}
        </FormModal>
      ) : null}
    </Card>
  )
}

// ── Prospect ─────────────────────────────────────────────────────────────────

interface ProspectPage { id: string; kind: string; status: string; name: string; email: string | null; phone: string | null; source: string; clientId: string | null; createdAt: string; data: Json; deal: { id: string; ref: string; address: string } | null; events: EventRow[] }

export function Prospect() {
  const { id = '' } = useParams()
  const { version, refresh, plan } = useAgency()
  const nav = useNavigate()
  const toast = useToast()
  const { data: p, error, reload } = useApi<ProspectPage>(`/agence/prospects/${id}`, version)
  const [act, setAct] = useState('')
  const [comment, setComment] = useState('')
  const [drop, setDrop] = useState(false)
  const [reason, setReason] = useState('')
  if (error && !p) return <LoadError message={error} retry={reload} />
  if (!p) return <Loader />
  const log = async (action: string, data?: Json) => {
    await api(`/agence/prospects/${id}`, { method: 'PUT', body: { action, data: data ?? {} } })
    refresh()
  }
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast.show('Copié.'))
  const comments = (p.data.comments ?? []) as Json[]
  return (
    <div className="page">
      <Head title={p.name}>
        {p.status === 'TODO' ? (
          <>
            <B onClick={() => setDrop(true)}>Classer sans suite</B>
            <B kind="main" onClick={async () => { const r = await api<{ clientId: string }>(`/agence/prospects/${id}/convert`, { method: 'POST' }); toast.show('Fiche client créée.'); refresh(); nav(`/agence/clients/${r.clientId}${p.kind === 'BUYER' ? '?onglet=recherches' : '?onglet=ventes'}`) }}>En faire un client</B>
          </>
        ) : p.clientId ? <B kind="main" to={`/agence/clients/${p.clientId}`}>Ouvrir la fiche client</B> : <B onClick={async () => { await api(`/agence/prospects/${id}/drop`, { method: 'POST', body: {} }); refresh() }}>Reprendre</B>}
      </Head>
      <div className="row"><Pill tone={p.status === 'TODO' ? 'copper' : p.status === 'CONVERTED' ? 'green' : undefined}>{{ TODO: 'À traiter', CONVERTED: 'Devenu client', DROPPED: 'Sans suite' }[p.status]}</Pill><Pill>{p.kind === 'SELLER' ? 'Veut vendre' : 'Veut acheter'}</Pill><span className="small muted">{p.source}, le {day(p.createdAt)}</span></div>
      <div className="cols">
        <div className="stack" style={{ gap: 20 }}>
          <Card title="Sa demande">
            {p.data.message ? <p style={{ whiteSpace: 'pre-line' }}>{p.data.message}</p> : <p className="muted">Pas de message.</p>}
            {p.deal ? <Link to={`/agence/ventes/${p.deal.id}/resume`}>Bien demandé : réf. {p.deal.ref}, {p.deal.address}</Link> : null}
          </Card>
          {p.kind === 'BUYER' ? <Wanted key={p.id} p={p} /> : null}
          <Card title="Commentaires">
            <Text label="Ajouter un commentaire" rows={2} value={comment} onChange={setComment} max={2000} />
            <div><B sm disabled={!comment.trim()} onClick={async () => { await log('Commentaire ajouté', { comments: [{ id: uid(), text: comment.trim(), at: new Date().toISOString() }, ...comments].slice(0, 50) }); setComment('') }}>Ajouter</B></div>
            <ul className="list">{comments.map((n) => <li key={n.id} style={{ padding: '9px 0' }}><span className="small muted">{day(n.at)}</span><p style={{ whiteSpace: 'pre-line' }}>{n.text}</p></li>)}</ul>
          </Card>
        </div>
        <div className="stack" style={{ gap: 20 }}>
          <Card title="Le contacter">
            {([[p.phone, 'tel', I.phone, 'Appeler'], [p.email, 'mailto', I.mail, 'Écrire']] as const).map(([v, s, i, l]) => v ? (
              <div key={s} className="row"><strong className="grow num" style={{ overflowWrap: 'anywhere' }}>{v}</strong><B sm onClick={() => copy(v)}>Copier</B><B sm href={`${s}:${v.replace(/\s/g, '')}`}><Icon d={i} size={16} /> {l}</B></div>
            ) : null)}
            {!p.phone && !p.email ? <p className="muted">Aucune coordonnée.</p> : null}
            <div className="chips">
              {['Appel : a répondu', 'Appel : message laissé', 'Email envoyé', 'Rendez-vous pris'].map((x) => <button key={x} type="button" className="chip" onClick={() => void log(x).then(() => toast.show('Noté.'), toast.error)}>{x}</button>)}
            </div>
            <Text label="Autre action" value={act} onChange={setAct} />
            <div className="row"><B sm disabled={!act.trim()} onClick={async () => { await log(act.trim()); setAct('') }}>Noter</B><B sm onClick={() => plan({ kind: 'REMINDER', title: `Rappeler ${p.name}${p.phone ? `, ${p.phone}` : ''}` })}><Icon d={I.bell} size={16} /> Programmer un rappel</B></div>
          </Card>
          <Card title="Historique"><History rows={p.events} /></Card>
        </div>
      </div>
      <Modal open={drop} onClose={() => setDrop(false)} title="Classer sans suite" actions={<B kind="main" onClick={async () => { await api(`/agence/prospects/${id}/drop`, { method: 'POST', body: { reason } }); setDrop(false); refresh() }}>Classer</B>}>
        <Text label="Raison (facultatif)" value={reason} onChange={setReason} />
      </Modal>
    </div>
  )
}

function Wanted({ p }: { p: ProspectPage }) {
  const { refresh } = useAgency()
  const a = useAuto<Json>(p.data.search ?? {}, (v) => api(`/agence/prospects/${p.id}`, { method: 'PUT', body: { data: { search: v } } }), refresh)
  return <Card title="Bien recherché" action={a.status}><Form fields={SEARCH.slice(1)} value={a.value} onChange={a.change} /></Card>
}
