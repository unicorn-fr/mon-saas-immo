import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Wordmark } from '../../components/Logo'
import { Loader, LoadError, Modal, useConfirm, useToast } from '../../components/kit'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { KINDS, type ClientRow, type Deal, type DealRow, type Json, type Me, type Ref } from './types'
import { Address, B, Choice, Icon, I, Note, Num, Pick, Text, Tick, eur, isoDay, num, plain, useApi, usePdf } from './ui'

/** Coque de l'espace agence : menu, ajout rapide, raccourcis et fenêtres communes à tous les écrans. */

export interface Compose { to: Ref[]; dealId?: string | null; dealIds?: string[]; kind?: 'MESSAGE' | 'PROPOSAL' | 'DOCUMENT'; template?: string; subject?: string; body?: string; attach?: string }
export interface Plan { kind?: string; dealId?: string; client?: Ref | null; title?: string }
interface Ctx {
  me: Me & { templates: Array<{ id: string; name: string; subject: string; body: string }> }
  version: number
  refresh: () => void
  compose: (c: Compose) => void
  plan: (p: Plan) => void
  offer: (dealId: string, client?: Ref | null) => void
  sms: (client: { id: string; phone: string | null }, dealId?: string | null) => Promise<void>
}
const C = createContext<Ctx | null>(null)
export const useAgency = () => {
  const c = useContext(C)
  if (!c) throw new Error('hors de l’espace agence')
  return c
}
export const memberName = (me: Me, id: string) => me.members.find((m) => m.id === id)?.name ?? ''

const NAV: Array<[string, string]> = [['/agence', 'Accueil'], ['/agence/ventes', 'Ventes'], ['/agence/biens', 'Biens'], ['/agence/clients', 'Clients'], ['/agence/prospects', 'Prospects'], ['/agence/compromis', 'Compromis'], ['/agence/agenda', 'Agenda'], ['/agence/statistiques', 'Statistiques']]

export function AgencyShell({ children }: { children: ReactNode }) {
  const { signOut } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const toast = useToast()
  const [version, setVersion] = useState(0)
  const me = useApi<Ctx['me']>('/agence/me', version)
  const [compose, setCompose] = useState<Compose | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [offer, setOffer] = useState<{ dealId: string; client?: Ref | null } | null>(null)
  const [add, setAdd] = useState<'deal' | 'client' | 'prospect' | null>(null)
  const [short, setShort] = useState(false)
  const refresh = () => setVersion((v) => v + 1)
  useEffect(() => setShort(false), [loc.pathname])
  useEffect(() => {
    // Le nombre de prospects à rappeler se met à jour tout seul pendant la journée.
    const t = window.setInterval(() => document.visibilityState === 'visible' && void me.reload(), 120_000)
    return () => window.clearInterval(t)
  }, [me.reload])
  if (!me.data) return me.error ? <LoadError message={me.error} retry={me.reload} /> : <Loader />
  if (!me.data.member) return <NoAgency me={me.data} done={refresh} />
  const m = me.data.member
  const ctx: Ctx = {
    me: me.data,
    version,
    refresh,
    compose: setCompose,
    plan: setPlan,
    offer: (dealId, client) => setOffer({ dealId, client }),
    sms: async (c, dealId) => {
      await api('/agence/messages/sms', { method: 'POST', body: { clientId: c.id, dealId: dealId ?? null } })
      window.location.href = `sms:${(c.phone ?? '').replace(/[^+\d]/g, '')}`
      refresh()
    },
  }
  const quick: Array<[string, () => void]> = [
    ['Une vente', () => setAdd('deal')],
    ['Un client', () => setAdd('client')],
    ['Un prospect', () => setAdd('prospect')],
    ['Un rendez-vous', () => setPlan({ kind: 'MEETING' })],
    ['Un rappel', () => setPlan({ kind: 'REMINDER' })],
  ]
  return (
    <C.Provider value={ctx}>
      <header className="top">
        <div className="top__in">
          <Link to="/agence" aria-label="Bailio, accueil" style={{ display: 'flex' }}>
            <Wordmark size={25} light />
          </Link>
          <nav aria-label="Menu principal">
            {NAV.map(([to, l]) => (
              <NavLink key={to} to={to} end={to === '/agence'}>
                {l}
                {to === '/agence/prospects' && me.data!.prospects ? <span className="count" aria-label={`${me.data!.prospects} à rappeler`}>{me.data!.prospects}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="top__end">
            <Menu label="Ajouter" button={<><Icon d={I.plus} /> <span className="hide-md">Ajouter</span></>}>
              {quick.map(([l, f]) => (
                <button key={l} type="button" onClick={f}>
                  {l}
                </button>
              ))}
            </Menu>
            <button type="button" className="b b--dark" aria-label="Raccourcis" onClick={() => setShort(true)}>
              <Icon d={I.spark} /> <span className="hide-md">Raccourcis</span>
            </button>
            <Menu label="Mon profil" button={<span aria-hidden style={{ fontWeight: 700 }}>{m.name.slice(0, 1).toUpperCase()}</span>}>
              <div style={{ padding: '8px 12px 10px' }}>
                <strong style={{ display: 'block' }}>{m.name}</strong>
                <span className="small muted">{me.data.agency!.name}</span>
              </div>
              <Link to="/agence/statistiques?conseiller=moi">Mon chiffre d’affaires</Link>
              <Link to="/agence/reglages">Réglages</Link>
              {me.data.hasEmail ? (
                <button type="button" onClick={() => void signOut().then(() => nav('/'))}>
                  Se déconnecter
                </button>
              ) : null}
            </Menu>
          </div>
        </div>
      </header>
      {!me.data.hasEmail ? <EmailBand /> : null}
      <main id="contenu" tabIndex={-1}>
        {children}
      </main>
      <nav className="bottom" aria-label="Menu du téléphone">
        <NavLink to="/agence" end><Icon d={I.home} size={21} />Accueil</NavLink>
        <NavLink to="/agence/ventes"><Icon d={I.sale} size={21} />Ventes</NavLink>
        <NavLink to="/agence/clients"><Icon d={I.people} size={21} />Clients</NavLink>
        <NavLink to="/agence/agenda"><Icon d={I.cal} size={21} />Agenda</NavLink>
        <MoreMenu prospects={me.data.prospects} />
      </nav>
      {short ? <Shortcuts close={() => setShort(false)} /> : null}
      {compose ? <Composer value={compose} close={() => setCompose(null)} /> : null}
      {plan ? <Planner value={plan} close={() => setPlan(null)} /> : null}
      {offer ? <OfferForm {...offer} close={() => setOffer(null)} /> : null}
      {add === 'deal' ? <NewDeal close={() => setAdd(null)} /> : null}
      {add === 'client' ? <NewClient close={() => setAdd(null)} done={(c) => nav(`/agence/clients/${c.id}?onglet=infos`)} /> : null}
      {add === 'prospect' ? <NewProspect close={() => setAdd(null)} done={(id) => (toast.show('Prospect ajouté.'), refresh(), nav(`/agence/prospects/${id}`))} /> : null}
    </C.Provider>
  )
}

function MoreMenu({ prospects }: { prospects: number }) {
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(true)}>
        <Icon d="M5 7h14M5 12h14M5 17h14" size={21} />
        Plus
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Menu" width={420}>
        <ul className="list">
          {[...NAV.slice(2, 3), ...NAV.slice(4, 6), NAV[7], ['/agence/carte', 'Carte du stock'], ['/agence/reglages', 'Réglages']].map(([to, l]) => (
            <li key={to}>
              <Link className="item" to={to}>
                <strong className="grow">{l}</strong>
                {to === '/agence/prospects' && prospects ? <span className="count">{prospects}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  )
}

function Menu({ label, button, children }: { label: string; button: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (setOpen(false), ref.current?.querySelector('button')?.focus())
    document.addEventListener('pointerdown', out)
    document.addEventListener('focusin', out)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', out)
      document.removeEventListener('focusin', out)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button type="button" className="b b--dark" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open ? (
        <div className="menu__pop panel-in" onClick={() => setOpen(false)}>
          {children}
        </div>
      ) : null}
    </div>
  )
}

function EmailBand() {
  return (
    <div style={{ background: 'var(--accentLight)', padding: '9px clamp(16px, 2.4vw, 34px)' }} className="row small">
      <span>Cet espace ne s’ouvre que dans ce navigateur.</span>
      <Link to="/agence/reglages?onglet=moi" style={{ fontWeight: 650, color: 'var(--accentInk)' }}>
        Ajouter mon email pour le retrouver partout
      </Link>
    </div>
  )
}

function NoAgency({ me, done }: { me: Me; done: () => void }) {
  const { signOut } = useAuth()
  const [name, setName] = useState('')
  const open = async (example: boolean) => {
    await api('/agence/open', { method: 'POST', body: { name, example } })
    done()
  }
  return (
    <main id="contenu" tabIndex={-1} className="doc" style={{ maxWidth: 560 }}>
      <Wordmark size={28} />
      <h1 style={{ marginTop: 20 }}>Votre agence</h1>
      {me.invitations.map((i) => (
        <Note key={i.id} title={`${i.agency} vous invite`}>
          <div style={{ marginTop: 8 }}>
            <B kind="main" onClick={async () => { await api(`/agence/invitations/${i.id}/accept`, { method: 'POST' }); done() }}>
              Rejoindre {i.agency}
            </B>
          </div>
        </Note>
      ))}
      <Text label="Nom de votre agence" value={name} onChange={setName} />
      <div className="row">
        <B kind={me.invitations.length ? undefined : 'main'} onClick={() => open(false)}>
          Créer mon espace
        </B>
        <B onClick={() => open(true)}>Voir avec un exemple</B>
      </div>
      <Link to="/compte">Mes anciens documents Bailio et mon compte</Link>
      <B kind="ghost" onClick={signOut}>Se déconnecter</B>
    </main>
  )
}

// ── Choisir un client ou un bien ─────────────────────────────────────────────

export function ClientPick({ label, value, onChange, exclude = [], w }: { label: string; value: Ref | null; onChange: (c: Ref | null) => void; exclude?: string[]; w?: number }) {
  const { version } = useAgency()
  const list = useApi<ClientRow[]>('/agence/clients', version)
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  if (value)
    return (
      <div className="field" style={w ? ({ '--w': w } as React.CSSProperties) : undefined}>
        <span className="lab">{label}</span>
        <div className="row" style={{ minHeight: 42 }}>
          <strong>{value.name}</strong>
          <B kind="ghost" sm onClick={() => onChange(null)}>
            Changer
          </B>
        </div>
      </div>
    )
  const hits = (list.data ?? []).filter((c) => !exclude.includes(c.id) && (!q || plain(`${c.name} ${c.email ?? ''} ${c.phone ?? ''}`).includes(plain(q)))).slice(0, 6)
  return (
    <div className="stack" style={{ gap: 6, ...(w ? ({ '--w': w } as React.CSSProperties) : {}) }}>
      <Text label={label} value={q} onChange={setQ} placeholder="Nom, email ou téléphone" />
      <ul className="list" style={{ maxHeight: 210, overflowY: 'auto' }}>
        {hits.map((c) => (
          <li key={c.id}>
            <button type="button" className="item" style={{ padding: '7px 2px' }} onClick={() => onChange({ id: c.id, name: c.name })}>
              <span className="grow">
                <strong className="t">{c.name}</strong>
                <span className="s">{c.status}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {list.data && !hits.length ? <span className="small muted">Aucun client ne correspond.</span> : null}
      <div>
        <B sm onClick={() => setCreating(true)}>
          <Icon d={I.plus} size={16} /> Nouveau client
        </B>
      </div>
      {creating ? <NewClient name={q} close={() => setCreating(false)} done={onChange} /> : null}
    </div>
  )
}

export function DealPick({ label, value, onChange, only }: { label: string; value: string | null | undefined; onChange: (id: string) => void; only?: (d: DealRow) => boolean }) {
  const { version } = useAgency()
  const list = useApi<DealRow[]>('/agence/deals', version)
  const rows = (list.data ?? []).filter((d) => d.id === value || (only ? only(d) : d.status !== 'CLOSED'))
  return <Pick label={label} value={value} onChange={onChange} options={rows.map((d) => [d.id, `${d.ref} · ${d.property.kindLabel} · ${d.property.address || 'adresse à compléter'}`] as [string, string])} w={12} empty="Aucun" />
}

/** Fenêtre avec un formulaire : Entrée valide, l'erreur s'affiche en haut. */
export function FormModal({ title, close, submit, action, children, width, danger, disabled }: { title: string; close: () => void; submit: () => Promise<unknown>; action: string; children: ReactNode; width?: number; danger?: boolean; disabled?: boolean }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const go = async (e?: FormEvent) => {
    e?.preventDefault()
    e?.stopPropagation()
    if (busy || disabled) return
    setBusy(true)
    try {
      await submit()
    } catch (err) {
      toast.error(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={close} title={title} width={width}>
      <form onSubmit={(e) => void go(e)} className="stack" style={{ gap: 18 }}>
        {children}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <B onClick={close}>Annuler</B>
          <button type="submit" className={`b ${danger ? 'b--danger' : 'b--main'}`} disabled={busy || disabled}>
            {action}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function NewDeal({ close }: { close: () => void }) {
  const nav = useNavigate()
  const { refresh } = useAgency()
  const [kind, setKind] = useState<string | null>('APARTMENT')
  const [address, setAddress] = useState<Json>({})
  const [seller, setSeller] = useState<Ref | null>(null)
  return (
    <FormModal
      title="Nouvelle vente"
      close={close}
      action="Créer le dossier"
      submit={async () => {
        const d = await api<{ id: string }>('/agence/deals', { method: 'POST', body: { kind: kind ?? 'APARTMENT', address, sellerId: seller?.id ?? null } })
        refresh()
        close()
        nav(`/agence/ventes/${d.id}/bien`)
      }}
    >
      <Choice label="Type de bien" value={kind} onChange={setKind} options={KINDS} />
      <Address label="Adresse" value={address} onChange={setAddress} />
      <ClientPick label="Vendeur (facultatif)" value={seller} onChange={setSeller} />
    </FormModal>
  )
}

export function NewClient({ close, done, name = '' }: { close: () => void; done: (c: Ref) => void; name?: string }) {
  const { refresh } = useAgency()
  const [v, setV] = useState<Json>({ kind: 'PERSON', lastName: name, communications: true })
  const set = (k: string) => (x: unknown) => setV({ ...v, [k]: x })
  return (
    <FormModal
      title="Nouveau client"
      close={close}
      action="Créer la fiche"
      submit={async () => {
        const { email, phone, communications, ...data } = v
        const c = await api<Ref>('/agence/clients', { method: 'POST', body: { email: email ?? '', phone: phone ?? '', data: { ...data, priority: 'Moyenne', consent: { communications } } } })
        refresh()
        close()
        done(c)
      }}
    >
      <div className="form">
        <Choice label="Le client est" w={12} value={v.kind} onChange={(x) => set('kind')(x ?? v.kind)} options={[['PERSON', 'Une personne'], ['COMPANY', 'Une société']]} />
        {v.kind === 'COMPANY' ? <Text label="Nom de la société" w={12} value={v.company} onChange={set('company')} /> : null}
        <Pick label="Civilité" w={3} value={v.civility} onChange={set('civility')} options={['Madame', 'Monsieur']} />
        <Text label="Prénom" w={4} value={v.firstName} onChange={set('firstName')} />
        <Text label="Nom" w={5} value={v.lastName} onChange={set('lastName')} />
        <Text label="Téléphone" type="tel" w={6} value={v.phone} onChange={set('phone')} />
        <Text label="Email" type="email" w={6} value={v.email} onChange={set('email')} />
        <Tick label="Accepte de recevoir les biens et les messages de l’agence" checked={v.communications} onChange={set('communications')} />
      </div>
    </FormModal>
  )
}

function NewProspect({ close, done }: { close: () => void; done: (id: string) => void }) {
  const [v, setV] = useState<Json>({ kind: 'BUYER', source: 'Agence' })
  const set = (k: string) => (x: unknown) => setV({ ...v, [k]: x })
  return (
    <FormModal title="Nouveau prospect" close={close} action="Ajouter" submit={async () => {
      const { message, ...b } = v
      const r = await api<{ id: string }>('/agence/prospects', { method: 'POST', body: { ...b, name: v.name ?? '', data: { message: message ?? '' } } })
      close()
      done(r.id)
    }}>
      <div className="form">
        <Choice label="Il souhaite" w={12} value={v.kind} onChange={(x) => set('kind')(x ?? v.kind)} options={[['BUYER', 'Acheter'], ['SELLER', 'Vendre']]} />
        <Text label="Prénom et nom" w={12} value={v.name} onChange={set('name')} />
        <Text label="Téléphone" type="tel" w={6} value={v.phone} onChange={set('phone')} />
        <Text label="Email" type="email" w={6} value={v.email} onChange={set('email')} />
        <Pick label="Provenance" w={12} empty={null} value={v.source} onChange={set('source')} options={['Agence', 'Téléphone', 'Leboncoin', 'SeLoger', 'Bien’ici', 'Recommandation', 'Prospection', 'Panneau', 'Autre']} />
        <Text label="Sa demande" w={12} rows={3} value={v.message} onChange={set('message')} />
      </div>
    </FormModal>
  )
}

// ── Message ──────────────────────────────────────────────────────────────────

const ATTACH: Array<[string, string]> = [['estimation', 'Avis de valeur'], ['mandat', 'Mandat'], ['fiche-commerciale', 'Fiche commerciale'], ['compromis', 'Compromis'], ['fiche-liaison', 'Fiche de liaison']]

function Composer({ value, close }: { value: Compose; close: () => void }) {
  const { me, refresh } = useAgency()
  const confirm = useConfirm()
  const toast = useToast()
  const first = me.templates.find((t) => t.id === value.template)
  const [to, setTo] = useState(value.to)
  const [adding, setAdding] = useState(!value.to.length)
  const [subject, setSubject] = useState(value.subject ?? first?.subject ?? '')
  const [body, setBody] = useState(value.body ?? first?.body ?? `Bonjour {client},\n\n\n\nBien à vous,\n{conseiller}`)
  const [attach, setAttach] = useState(value.attach ?? '')
  if (!me.hasEmail)
    return (
      <Modal open onClose={close} title="Ajoutez d’abord votre email" width={460}>
        <p>Vos clients répondent à votre adresse. Une fois confirmée, vous pourrez leur écrire d’ici.</p>
        <div onClick={close}>
          <B kind="main" to="/agence/reglages?onglet=moi">Ajouter mon email</B>
        </div>
      </Modal>
    )
  return (
    <FormModal
      title="Écrire un email"
      width={660}
      close={close}
      action={`Envoyer${to.length > 1 ? ` à ${to.length} personnes` : ''}`}
      disabled={!to.length}
      submit={async () => {
        if (!(await confirm({ title: to.length > 1 ? `Envoyer à ${to.length} personnes ?` : `Envoyer à ${to[0].name} ?`, text: `« ${subject} »${attach ? ', avec le document en pièce jointe' : ''}. Les réponses arriveront à ${me.user.email}.` }))) return
        const r = await api<{ sent: number; refused: string[] }>('/agence/messages', { method: 'POST', timeout: 90_000, body: { clientIds: to.map((c) => c.id), subject, body, kind: value.kind ?? 'MESSAGE', dealId: value.dealId ?? null, dealIds: value.dealIds, attach: attach || null } })
        if (r.refused.length) toast.show(`${r.sent} envoyé${r.sent > 1 ? 's' : ''}. Non envoyé : ${r.refused.join(' ; ')}`, r.sent ? 'ok' : 'error')
        else toast.show(r.sent > 1 ? `${r.sent} emails envoyés.` : 'Email envoyé.')
        refresh()
        if (r.sent) close()
      }}
    >
      <div className="field">
        <span className="lab">Destinataires</span>
        <div className="row">
          {to.map((c) => (
            <span key={c.id} className="pill pill--fir" style={{ fontSize: 14 }}>
              {c.name}
              <button type="button" aria-label={`Retirer ${c.name}`} style={{ border: 0, background: 'none', padding: 2, display: 'flex' }} onClick={() => setTo(to.filter((x) => x.id !== c.id))}>
                <Icon d={I.close} size={14} />
              </button>
            </span>
          ))}
          <B sm onClick={() => setAdding(!adding)}>Ajouter</B>
        </div>
      </div>
      {adding ? <ClientPick label="Chercher un client" value={null} exclude={to.map((c) => c.id)} onChange={(c) => c && (setTo([...to, c]), setAdding(false))} /> : null}
      <div className="form">
        <Pick label="Partir d’une trame" w={value.dealId ? 6 : 12} value="" empty="Message libre" onChange={(id) => {
          const t = me.templates.find((x) => x.id === id)
          if (t) (setSubject(t.subject), setBody(t.body))
        }} options={me.templates.map((t) => [t.id, t.name] as [string, string])} />
        {value.dealId ? <Pick label="Pièce jointe" w={6} value={attach} onChange={setAttach} empty="Aucune" options={ATTACH} /> : null}
        <Text label="Objet" w={12} value={subject} onChange={setSubject} max={200} />
        <Text label="Message" w={12} rows={10} value={body} onChange={setBody} max={6000} hint="{client}, {bien}, {conseiller} et {agence} sont remplacés à l’envoi." />
      </div>
      {value.dealIds?.length ? <Note>{value.dealIds.length} bien{value.dealIds.length > 1 ? 's' : ''} ajouté{value.dealIds.length > 1 ? 's' : ''} à la fin du message, avec prix et lien.</Note> : null}
    </FormModal>
  )
}

// ── Rendez-vous et offre ─────────────────────────────────────────────────────

function Planner({ value, close }: { value: Plan; close: () => void }) {
  const { refresh } = useAgency()
  const toast = useToast()
  const [kind, setKind] = useState<string>(value.kind ?? 'MEETING')
  const [date, setDate] = useState(isoDay(new Date(Date.now() + 86_400_000)))
  const [time, setTime] = useState(value.kind === 'REMINDER' ? '09:00' : '14:00')
  const [client, setClient] = useState<Ref | null>(value.client ?? null)
  const [dealId, setDealId] = useState(value.dealId ?? '')
  const [title, setTitle] = useState(value.title ?? '')
  const [note, setNote] = useState('')
  return (
    <FormModal title={kind === 'REMINDER' ? 'Programmer un rappel' : 'Planifier un rendez-vous'} close={close} action={kind === 'REMINDER' ? 'Programmer' : 'Planifier'} submit={async () => {
      if (!date || !time) throw new Error('Indiquez la date et l’heure.')
      await api('/agence/appointments', { method: 'POST', body: { kind, title, startsAt: new Date(`${date}T${time}`).toISOString(), dealId: dealId || null, clientId: client?.id ?? null, note } })
      toast.show('Ajouté à votre agenda.')
      refresh()
      close()
    }}>
      <Choice label="Type" value={kind} onChange={(x) => x && setKind(x)} options={[['VISIT', 'Visite'], ['ESTIMATE', 'Estimation'], ['SIGNING', 'Signature'], ['MEETING', 'Autre rendez-vous'], ['REMINDER', 'Rappel']]} />
      <div className="form">
        <Text label="Date" type="date" w={6} value={date} onChange={setDate} half />
        <Text label="Heure" type="time" w={6} value={time} onChange={setTime} half />
        <DealPick label={kind === 'VISIT' ? 'Bien visité' : 'Vente (facultatif)'} value={dealId} onChange={setDealId} only={kind === 'VISIT' ? (d) => Boolean(d.mandate?.signedAt) && !['SOLD', 'CLOSED'].includes(d.status) : undefined} />
        <ClientPick label={kind === 'VISIT' ? 'Visiteur' : 'Client (facultatif)'} value={client} onChange={setClient} w={12} />
        <Text label={kind === 'REMINDER' ? 'Que faut-il faire' : 'Titre (facultatif)'} w={12} value={title} onChange={setTitle} max={200} />
        <Text label="Note" w={12} rows={2} value={note} onChange={setNote} max={2000} />
      </div>
    </FormModal>
  )
}

function OfferForm({ dealId, client: first, close }: { dealId: string; client?: Ref | null; close: () => void }) {
  const { refresh, version } = useAgency()
  const toast = useToast()
  const deal = useApi<Deal>(`/agence/deals/${dealId}`, version)
  const [client, setClient] = useState<Ref | null>(first ?? null)
  const [v, setV] = useState<Json>({})
  const set = (k: string) => (x: unknown) => setV({ ...v, [k]: x })
  const price = deal.data?.priceCents
  return (
    <FormModal title="Nouvelle offre" close={close} action="Enregistrer l’offre" submit={async () => {
      if (!client) throw new Error('Choisissez l’acquéreur.')
      await api('/agence/offers', { method: 'POST', body: { dealId, clientId: client.id, amountCents: v.amountCents ?? 0, validUntil: v.validUntil || null, contributionCents: v.contributionCents ?? null, loanCents: v.loanCents ?? null, conditions: v.conditions ?? '' } })
      toast.show('Offre enregistrée.')
      refresh()
      close()
    }}>
      <ClientPick label="Acquéreur" value={client} onChange={setClient} exclude={deal.data?.sellers.map((s) => s.id)} />
      <div className="form">
        <Num label="Montant" money w={6} value={v.amountCents} onChange={set('amountCents')} hint={price ? `Prix demandé : ${eur(price)}` : undefined} />
        <Text label="Valable jusqu’au" type="date" w={6} value={v.validUntil} onChange={set('validUntil')} />
        <Num label="Apport" money w={6} value={v.contributionCents} onChange={set('contributionCents')} />
        <Num label="Prêt demandé" money w={6} value={v.loanCents} onChange={set('loanCents')} />
        <Text label="Conditions" rows={2} w={12} value={v.conditions} onChange={set('conditions')} max={2000} />
      </div>
    </FormModal>
  )
}

// ── Raccourcis : ils changent selon la vente ou le client ouvert ─────────────

function Shortcuts({ close }: { close: () => void }) {
  const { me, compose, plan, sms, version } = useAgency()
  const loc = useLocation()
  const nav = useNavigate()
  const pdf = usePdf()
  const toast = useToast()
  const dealId = /^\/agence\/ventes\/([^/]+)/.exec(loc.pathname)?.[1] ?? null
  const clientId = /^\/agence\/clients\/([^/]+)/.exec(loc.pathname)?.[1] ?? null
  const deal = useApi<Deal>(dealId ? `/agence/deals/${dealId}` : null, version).data
  const client = useApi<{ id: string; name: string; phone: string | null; email: string | null }>(clientId ? `/agence/clients/${clientId}` : null, version).data
  const [tool, setTool] = useState<'loan' | 'gain' | 'letter' | 'help' | null>(null)
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[role=dialog][aria-modal=true]') && close()
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('keydown', esc)
      prev?.focus?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const full = (r?: Ref) => deal?.people.find((p) => p.id === r?.id)
  const seller = full(deal?.sellers[0])
  const buyer = full(deal?.buyers[0])
  const go = (p: string) => () => (close(), nav(p))
  const page = (p: string) => go(`/agence/ventes/${dealId}/${p}`)
  const doc = (n: string) => () => void pdf(`/deals/${dealId}/doc/${n}.pdf`)
  const then = (f: () => void) => () => (close(), f())
  const S = ({ i, l, on, off }: { i: string; l: string; on: () => unknown; off?: boolean }) => (
    <button type="button" disabled={off} onClick={() => void Promise.resolve(on()).catch(toast.error)}>
      <Icon d={i} /> {l}
    </button>
  )
  const who = (label: string, c: typeof seller, role: 'vendeur' | 'acquereur') => (
    <section>
      <h3>{label}{c ? ` : ${c.name}` : ''}</h3>
      {!c ? <p className="small muted" style={{ marginBottom: 7 }}>Pas encore dans le dossier.</p> : null}
      <div className="short">
        <S i={I.mail} l="Écrire un email" off={!c?.email} on={then(() => compose({ to: [c!], dealId }))} />
        <S i={I.sms} l="Envoyer un SMS" off={!c?.phone} on={() => sms(c!, dealId)} />
        <S i={I.bell} l="Rappel" off={!c} on={then(() => plan({ kind: 'REMINDER', dealId: dealId!, client: c, title: `Rappeler ${c!.name}` }))} />
        <S i={I.shield} l="Conformité" off={!c} on={page(`${role}?onglet=conformite`)} />
        {role === 'vendeur' ? <S i={I.doc} l="Compte rendu" on={page('compte-rendu')} /> : <S i={I.mail} l="Relancer" off={!c?.email} on={then(() => compose({ to: [c!], dealId, template: 'relance' }))} />}
        {role === 'acquereur' ? <S i={I.trash} l="Gérer l’acquéreur" on={page('acquereur')} /> : null}
      </div>
    </section>
  )
  return (
    <>
      <div role="presentation" onClick={close} style={{ position: 'fixed', inset: 0, background: 'var(--overlay)', zIndex: 45 }} />
      <aside className="drawer" style={{ zIndex: 48 }} ref={ref} tabIndex={-1} role="dialog" aria-label="Raccourcis">
        <div className="drawer__head">
          <h2>Raccourcis</h2>
          <button type="button" className="b b--dark b--icon" aria-label="Fermer les raccourcis" onClick={close}>
            <Icon d={I.close} />
          </button>
        </div>
        <div className="drawer__body">
          {deal ? (
            <>
              <section>
                <h3>Le bien {deal.ref}</h3>
                <div className="short">
                  <S i={I.doc} l="Fiche de visite interne" on={doc('fiche-nego')} />
                  <S i={I.doc} l="Fiche commerciale" on={doc('fiche-commerciale')} />
                  <a href={`https://www.openstreetmap.org/${deal.property.lat ? `?mlat=${deal.property.lat}&mlon=${deal.property.lon}#map=18/${deal.property.lat}/${deal.property.lon}` : ''}`} target="_blank" rel="noopener noreferrer"><Icon d={I.pin} /> Localiser</a>
                  {deal.adUrl ? <a href={deal.adUrl} target="_blank" rel="noopener"><Icon d={I.link} /> Voir l’annonce</a> : <S i={I.link} l="Publier l’annonce" on={page('annonce')} />}
                  <S i={I.spark} l="Rédiger l’annonce" on={page('annonce')} />
                  <S i={I.chart} l="Suivi des portails" on={page('annonce?onglet=portails')} />
                  <S i={I.photo} l="Photos" on={page('photos')} />
                  <S i={I.doc} l="Affiche vitrine" on={doc('affiche')} />
                </div>
              </section>
              {who('Vendeur', seller, 'vendeur')}
              {who('Acquéreur', buyer, 'acquereur')}
              <section>
                <h3>Vente et administratif</h3>
                <div className="short">
                  <S i={I.doc} l="Fiche de liaison" on={doc('fiche-liaison')} />
                  <S i={I.euro} l="Note d’honoraires" on={doc('honoraires')} />
                  <S i={I.euro} l="Plus-value" on={() => setTool('gain')} />
                  <S i={I.shield} l="Diagnostics" on={page('diagnostics')} />
                </div>
              </section>
            </>
          ) : null}
          {client ? (
            <section>
              <h3>{client.name}</h3>
              <div className="short">
                <S i={I.mail} l="Écrire un email" off={!client.email} on={then(() => compose({ to: [client] }))} />
                <S i={I.sms} l="Envoyer un SMS" off={!client.phone} on={() => sms(client)} />
                <S i={I.bell} l="Rappel" on={then(() => plan({ kind: 'REMINDER', client, title: `Rappeler ${client.name}` }))} />
                <S i={I.cal} l="Rendez-vous" on={then(() => plan({ kind: 'MEETING', client }))} />
              </div>
            </section>
          ) : null}
          <section>
            <h3>Mon activité</h3>
            <div className="short">
              <S i={I.star} l="Priorités du jour" on={go('/agence#priorites')} />
              <S i={I.sale} l="Mon stock" on={go('/agence/ventes?conseiller=moi&statut=AVAILABLE')} />
              <S i={I.cal} l="Mes visites" on={go('/agence/agenda?type=VISIT')} />
              <S i={I.home} l="Nouveaux biens" on={go('/agence/biens?tri=recent')} />
              <S i={I.people} l="Anciens clients" on={go('/agence/clients?statut=anciens')} />
              <S i={I.mail} l="Demander une recommandation" on={then(() => compose({ to: [], template: 'recommandation' }))} />
            </div>
          </section>
          <section>
            <h3>Prospection</h3>
            <div className="short">
              <S i={I.pin} l="Carte du stock" on={go('/agence/carte')} />
              <S i={I.doc} l="Courrier aux voisins" on={() => setTool('letter')} />
            </div>
          </section>
          <section>
            <h3>Outils</h3>
            <div className="short">
              <S i={I.euro} l="Calculer un prêt" on={() => setTool('loan')} />
              <S i={I.doc} l="Registre des mandats" on={() => pdf('/register.pdf')} />
              <S i={I.mail} l="Mes trames" on={go('/agence/reglages?onglet=trames')} />
              <S i={I.gear} l="Réglages" on={go('/agence/reglages')} />
              <S i={I.star} l="Prise en main" on={() => setTool('help')} />
            </div>
          </section>
        </div>
      </aside>
      {tool === 'loan' ? <LoanModal close={() => setTool(null)} price={deal?.priceCents} /> : null}
      {tool === 'gain' && deal ? <GainModal deal={deal} close={() => setTool(null)} /> : null}
      {tool === 'letter' ? <LetterModal dealId={dealId} agency={me.agency!.name} name={me.member!.name} phone={me.member!.phone} close={() => setTool(null)} /> : null}
      {tool === 'help' ? (
        <Modal open onClose={() => setTool(null)} title="Une vente, de bout en bout">
          <ol style={{ margin: 0, paddingLeft: 20 }} className="stack">
            <li>Créez la vente avec « Ajouter », puis complétez le bien.</li>
            <li>Estimez-le : Bailio lit les ventes réelles autour de l’adresse.</li>
            <li>Préparez le mandat, imprimez-le, notez sa signature.</li>
            <li>Publiez l’annonce et proposez le bien aux acquéreurs qui le cherchent.</li>
            <li>Notez visites et offres, puis acceptez une offre.</li>
            <li>Préparez le compromis, levez les conditions, notez l’acte signé.</li>
          </ol>
          <p>La ligne cuivre en haut de chaque dossier montre où vous en êtes, avec la prochaine action.</p>
        </Modal>
      ) : null}
    </>
  )
}

/** Mensualité hors assurance (même formule que server/src/domain/agency.ts). */
export const monthly = (capital: number, rate: number, months: number) => {
  if (!(capital > 0) || !(months > 0)) return 0
  const r = rate / 100 / 12
  return Math.round(r === 0 ? capital / months : (capital * r) / (1 - (1 + r) ** -months))
}
export function LoanModal({ close, price }: { close: () => void; price?: number | null }) {
  const [v, setV] = useState<Json>({ price: price ?? null, down: null, fees: null, rate: 3.5, years: 20 })
  const set = (k: string) => (x: number | null) => setV({ ...v, [k]: x })
  const cap = Math.max(0, (v.price ?? 0) + (v.fees ?? 0) - (v.down ?? 0))
  const m = monthly(cap, num(v.rate) ?? 0, (v.years ?? 0) * 12)
  return (
    <Modal open onClose={close} title="Calculer un prêt">
      <div className="form">
        <Num label="Prix du bien" money w={6} value={v.price} onChange={set('price')} />
        <Num label="Frais de notaire" money w={6} value={v.fees} onChange={set('fees')} />
        <Num label="Apport" money w={6} value={v.down} onChange={set('down')} />
        <Num label="Taux annuel" suffix="%" w={3} value={v.rate} onChange={set('rate')} hint="À saisir" />
        <Num label="Durée" suffix="ans" w={3} value={v.years} onChange={set('years')} />
      </div>
      <Note tone="ok" title={`${eur(m)} par mois, hors assurance`}>
        Montant emprunté : {eur(cap)}. Intérêts sur la durée : {eur(Math.max(0, m * (v.years ?? 0) * 12 - cap))}. Estimation, la banque décide.
      </Note>
    </Modal>
  )
}

function GainModal({ deal, close }: { deal: Deal; close: () => void }) {
  const pdf = usePdf()
  const [v, setV] = useState<Json>({ saleCents: deal.compromise ? deal.data.compromise?.priceCents ?? deal.priceCents : deal.priceCents, years: 10, mainHome: false })
  const [r, setR] = useState<Json | null>(null)
  const set = (k: string) => (x: unknown) => (setR(null), setV({ ...v, [k]: x }))
  const input = () => ({ saleCents: v.saleCents ?? 0, purchaseCents: v.purchaseCents ?? 0, years: Math.floor(v.years ?? 0), feesCents: v.feesCents ?? null, worksCents: v.worksCents ?? null, mainHome: v.mainHome })
  return (
    <FormModal title="Plus-value du vendeur" close={close} action="Calculer" submit={async () => setR(await api<Json>(`/agence/deals/${deal.id}/gain`, { method: 'POST', body: input() }))}>
      <div className="form">
        <Num label="Prix de vente" money w={6} value={v.saleCents} onChange={set('saleCents')} />
        <Num label="Prix d’achat" money w={6} value={v.purchaseCents} onChange={set('purchaseCents')} />
        <Num label="Années de détention" w={4} value={v.years} onChange={set('years')} />
        <Num label="Frais d’achat" money w={4} value={v.feesCents} onChange={set('feesCents')} hint="Vide : 7,5 %" />
        <Num label="Travaux" money w={4} value={v.worksCents} onChange={set('worksCents')} hint="Vide : 15 % après 5 ans" />
        <Tick label="C’est sa résidence principale" checked={v.mainHome} onChange={set('mainHome')} />
      </div>
      {r ? (
        <Note tone="ok" title={r.exempt ?? `Impôt estimé : ${eur(r.totalCents)}`}>
          Plus-value : {eur(r.grossCents)}. {!r.exempt ? `Impôt sur le revenu ${eur(r.taxCents)}, prélèvements sociaux ${eur(r.socialCents)}. ` : ''}
          {r.surtax ? 'Une taxe supplémentaire peut s’ajouter au-delà de 50 000 €. ' : ''}Le notaire fait le calcul définitif.
          <div style={{ marginTop: 8 }}>
            <B sm onClick={() => pdf(`/deals/${deal.id}/gain.pdf`, input())}>Ouvrir le PDF</B>
          </div>
        </Note>
      ) : null}
    </FormModal>
  )
}

function LetterModal({ dealId, agency, name, phone, close }: { dealId: string | null; agency: string; name: string; phone: string | null; close: () => void }) {
  const pdf = usePdf()
  const [id, setId] = useState(dealId ?? '')
  const [text, setText] = useState(`Madame, Monsieur,\n\nNotre agence vend un bien tout près de chez vous. Plusieurs acquéreurs cherchent dans votre quartier.\n\nVous pensez à vendre, ou vous aimeriez connaître la valeur de votre logement ? Je vous propose une estimation gratuite, sans engagement.\n\nBien à vous,\n${name === 'Vous' ? agency : `${name}, ${agency}`}${phone ? `\n${phone}` : ''}`)
  return (
    <FormModal title="Courrier aux voisins" close={close} action="Ouvrir le courrier" disabled={!id} submit={() => pdf(`/deals/${id}/neighbours.pdf`, { text })}>
      <DealPick label="Autour de quel bien" value={id} onChange={setId} />
      <Text label="Lettre" rows={12} max={4000} value={text} onChange={setText} hint="Respectez la mention « pas de publicité » des boîtes aux lettres." />
    </FormModal>
  )
}

