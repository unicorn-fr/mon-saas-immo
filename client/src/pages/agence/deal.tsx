import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader, LoadError, Modal, useConfirm, useToast } from '../../components/kit'
import { SignaturePad } from '../../components/SignaturePad'
import { api } from '../../lib/api'
import { ADDRESS, FACING, FEATURES, KYC, NOTARY, OUTDOORS, ROOMS, SELLER_PROFILE } from './fields'
import { ApptRow, StatusPill, useQuery } from './lists'
import { ClientInfo, Files, History, Messages, OFFER_STATUS, SideMenu } from './people'
import { ClientPick, memberName, useAgency } from './shell'
import { KINDS, kindName, type ClientFull, type Deal, type Json, type Ref } from './types'
import { B, Card, Choice, Empty, Form, Icon, I, Note, Num, Photo, Pick, Pill, Tabs, Text, Tick, Upload, day, eur, eurc, isoDay, uid, useApi, useAuto, usePdf } from './ui'

/** Dossier de vente : le fil en haut, une rubrique à la fois, tout s'enregistre seul. */

const DONE: Record<string, (d: Deal) => boolean> = {
  vendeur: (d) => d.sellers.length > 0 && d.kycOk,
  'profil-vendeur': (d) => Boolean(d.data.sellerProfile?.whySell),
  bien: (d) => Boolean(d.property.address && (d.property.surface || d.property.kind === 'PARKING')),
  photos: (d) => (d.data.photos ?? []).length > 0,
  estimation: (d) => Boolean(d.estimate?.priceCents),
  mandat: (d) => Boolean(d.mandate?.signedAt),
  diagnostics: (d) => (d.data.diagnostics ?? []).some((x: Json) => x.doneAt),
  annonce: (d) => d.online || (d.data.ad?.portals ?? []).some((p: Json) => p.online),
  'compte-rendu': (d) => Boolean(d.data.report?.firstSentAt),
  visites: (d) => d.visits.some((v) => v.kind === 'VISIT' && v.doneAt),
  offres: (d) => d.offers.some((o) => o.status === 'ACCEPTED'),
  acquereur: (d) => d.buyers.length > 0 && d.buyers.every((b) => d.data.kyc?.[b.id]?.validatedAt),
  compromis: (d) => Boolean(d.compromise?.signedAt),
  conditions: (d) => Boolean(d.compromise?.signedAt) && d.compromise!.conditions.every((c) => c.liftedAt),
  sequestre: (d) => Boolean(d.data.compromise?.escrow?.receivedAt),
  acte: (d) => Boolean(d.deed?.signedAt),
}
const MENU: Array<[string, Array<[string, string]>]> = [
  ['Le dossier', [['resume', 'Vue d’ensemble'], ['documents', 'Documents'], ['messages', 'Messages envoyés'], ['repartition', 'Clés de répartition']]],
  ['Estimer', [['vendeur', 'Vendeur'], ['profil-vendeur', 'Son projet'], ['bien', 'Le bien'], ['photos', 'Photos'], ['estimation', 'Estimation'], ['mandat', 'Mandat']]],
  ['Commercialiser', [['acquereurs', 'Acquéreurs potentiels'], ['diagnostics', 'Diagnostics'], ['prestations', 'Prestations'], ['annonce', 'Annonce'], ['affiche', 'Affiche et panneaux'], ['compte-rendu', 'Compte rendu']]],
  ['Visiter', [['visites', 'Visites'], ['offres', 'Offres']]],
  ['Conclure', [['acquereur', 'Acquéreur'], ['compromis', 'Compromis'], ['conditions', 'Conditions suspensives'], ['sequestre', 'Séquestre'], ['acte', 'Acte et honoraires']]],
]
const NEEDS_MANDATE = ['acquereurs', 'diagnostics', 'prestations', 'annonce', 'affiche', 'compte-rendu', 'visites', 'offres']
const NEEDS_OFFER = ['acquereur', 'compromis']
const NEEDS_DEAL = ['conditions', 'sequestre', 'acte']

function Fil({ d }: { d: Deal }) {
  const at = (() => {
    if (d.deed?.signedAt) return 6
    if (d.compromise?.signedAt) return 5
    if (d.offers.some((o) => o.status === 'ACCEPTED')) return 4
    if (d.mandate?.signedAt) return d.visits.some((v) => v.kind === 'VISIT') || d.online || (d.data.ad?.portals ?? []).some((p: Json) => p.online) ? 3 : 2
    return d.estimate?.priceCents ? 1 : 0
  })()
  const accepted = d.offers.find((o) => o.status === 'ACCEPTED')
  const visits = d.visits.filter((v) => v.kind === 'VISIT').length
  const steps: Array<[string, string]> = [
    ['Estimation', d.estimate?.date ? day(d.estimate.date) : 'à faire'],
    ['Mandat', d.mandate?.signedAt ? (d.dates.end ? `jusqu’au ${day(d.dates.end)}` : day(d.mandate.signedAt)) : 'à signer'],
    ['Commercialisation', visits ? `${visits} visite${visits > 1 ? 's' : ''}` : d.online ? 'en ligne' : ''],
    ['Offre', accepted ? eur(accepted.amountCents) : ''],
    ['Compromis', d.compromise?.signedAt ? day(d.compromise.signedAt) : ''],
    ['Acte', d.deed?.signedAt ? day(d.deed.signedAt) : d.deed?.expectedAt ? `prévu ${day(d.deed.expectedAt)}` : ''],
  ]
  return (
    <ol className="fil" aria-label="Avancement de la vente">
      {steps.map(([l, s], i) => (
        <li key={l} className={i < at ? 'on' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
          <b>{l}</b>
          <span>{s || '\u00a0'}</span>
        </li>
      ))}
    </ol>
  )
}

export function Vente() {
  const { id = '', page = 'resume' } = useParams()
  const { version } = useAgency()
  const nav = useNavigate()
  const { data: d, error, reload } = useApi<Deal>(`/agence/deals/${id}`, version)
  if (error && !d) return <LoadError message={error} retry={reload} />
  if (!d) return <Loader />
  const go = (p: string) => (nav(`/agence/ventes/${id}/${p}`), window.scrollTo({ top: 0 }))
  const signed = Boolean(d.mandate?.signedAt)
  const accepted = d.offers.some((o) => o.status === 'ACCEPTED')
  const lock =
    NEEDS_MANDATE.includes(page) && !signed ? ['Faites d’abord signer le mandat', 'La loi interdit de commercialiser un bien sans mandat signé.', 'mandat', 'Aller au mandat']
      : NEEDS_OFFER.includes(page) && !accepted && !d.compromise ? ['Acceptez d’abord une offre', 'Elle donne l’acquéreur et le prix du compromis.', 'offres', 'Voir les offres']
        : NEEDS_DEAL.includes(page) && !d.compromise?.createdAt ? ['Préparez d’abord le compromis', 'Conditions, séquestre et acte en découlent.', 'compromis', 'Aller au compromis']
          : null
  const P = PAGES[page] ?? PAGES.resume
  const groups = MENU.map(([g, items]) => [g, items.map(([k, l]) => [k, l, DONE[k]?.(d)] as [string, string, boolean?])] as [string, Array<[string, string, boolean?]>])
  return (
    <div className="page">
      <div className="dealhead">
        <Photo id={d.photo} />
        <div style={{ minWidth: 0 }}>
          <h1>{d.property.kindLabel}{d.property.surface ? ` ${String(d.property.surface).replace('.', ',')} m²` : ''}{d.property.city ? `, ${d.property.city}` : ''}</h1>
          <p className="muted" style={{ margin: '4px 0 7px' }}>{d.property.address || 'Adresse à compléter'} · réf. {d.ref}</p>
          <div className="row" style={{ gap: 6 }}>
            <StatusPill s={d.status} />
            {d.offMarket ? <Pill>Vente discrète</Pill> : null}
            {d.sellers.map((s) => <Link key={s.id} to={`/agence/clients/${s.id}`} className="small">{s.name}</Link>)}
          </div>
        </div>
        <div className="dealhead__price num">{eur(d.priceCents ?? d.estimate?.priceCents)}</div>
      </div>
      {d.status === 'CLOSED' ? <Note title="Dossier classé sans suite">{d.data.closed?.reason}</Note> : <Fil d={d} />}
      {d.next && d.next.page !== page ? (
        <div className="next"><span><span className="small muted">Prochaine étape</span><br /><strong>{d.next.label}</strong></span><button type="button" className={`b ${page === 'resume' ? 'b--main' : ''}`} onClick={() => go(d.next!.page)}>Y aller</button></div>
      ) : null}
      <div className="deal">
        <SideMenu label="Rubriques du dossier" groups={groups} value={PAGES[page] ? page : 'resume'} onPick={go} />
        <div className="stack" style={{ gap: 20, minWidth: 0 }}>
          {lock ? <Card><Empty title={lock[0]}><p className="muted">{lock[1]}</p><B kind="main" onClick={() => go(lock[2])}>{lock[3]}</B></Empty></Card> : <P key={`${d.id}-${page}`} d={d} go={go} />}
        </div>
      </div>
    </div>
  )
}

interface PageProps { d: Deal; go: (p: string) => void }

/** Une rubrique enregistrée telle quelle (`section`). */
function useSection<T>(d: Deal, section: string, initial: T) {
  const { refresh } = useAgency()
  return useAuto<T>(initial, (value) => api(`/agence/deals/${d.id}/section/${section}`, { method: 'PUT', body: { value } }), refresh)
}
function useAct(d: Deal) {
  const { refresh } = useAgency()
  const toast = useToast()
  return async (path: string, body?: unknown, msg?: string, method: 'POST' | 'PUT' | 'DELETE' = 'POST') => {
    const r = await api<Json>(`/agence/deals/${d.id}${path}`, { method, body: body ?? (method === 'DELETE' ? undefined : {}), timeout: 60_000 })
    if (msg) toast.show(msg)
    refresh()
    return r
  }
}

// ── Le dossier ───────────────────────────────────────────────────────────────

function Resume({ d, go }: PageProps) {
  const { me } = useAgency()
  const act = useAct(d)
  const [close, setClose] = useState(false)
  const [reason, setReason] = useState('')
  const left = [
    ['Mandat', d.mandate?.signedAt ? `n° ${d.mandate.number}, signé le ${day(d.mandate.signedAt)}` : d.mandate?.number ? `n° ${d.mandate.number}, à signer` : 'à préparer'],
    ['Échéance', day(d.dates.end)],
    ['Fin de l’exclusivité', day(d.dates.exclusivityEnd)],
    ['Honoraires TTC', eur(d.data.mandate?.feesCents)],
    ['Net vendeur', eur(d.fees?.netCents)],
    ['Compromis', day(d.compromise?.signedAt)],
    ['Acte', d.deed?.signedAt ? day(d.deed.signedAt) : day(d.deed?.expectedAt)],
  ].filter(([, v]) => v)
  return (
    <>
      <div className="cols">
        <Card title="Informations générales">
          <table className="t"><tbody>{left.map(([l, v]) => <tr key={l}><th scope="row" style={{ background: 'none' }}>{l}</th><td className="num">{v}</td></tr>)}</tbody></table>
          <div className="row"><B sm onClick={() => go('bien')}>Fiche du bien</B><B sm onClick={() => go('mandat')}>Mandat</B></div>
        </Card>
        <Card title="Suivi">
          {me.members.filter((m) => m.accepted && !m.revoked).length > 1 ? <Pick label="Conseiller" empty={null} value={d.memberId} onChange={(v) => void act('/owner', { memberId: v }, 'Dossier confié.', 'PUT')} options={me.members.filter((m) => m.accepted && !m.revoked).map((m) => [m.id, m.name] as [string, string])} /> : <p>Suivi par <strong>{memberName(me, d.memberId)}</strong></p>}
          <Tick label="Vente discrète, hors annonces" checked={d.offMarket} onChange={() => void act('/off-market', {}, d.offMarket ? 'Fin de la vente discrète.' : 'Vente discrète : l’annonce est retirée.')} />
          {d.status === 'CLOSED' ? <B onClick={() => act('/reopen', {}, 'Dossier rouvert.')}>Rouvrir le dossier</B> : d.status !== 'SOLD' ? <div><B sm onClick={() => setClose(true)}>Classer sans suite</B></div> : null}
        </Card>
      </div>
      <Card title="Historique"><History rows={d.events.slice(0, 30)} /></Card>
      <Modal open={close} onClose={() => setClose(false)} title="Classer sans suite" actions={<B kind="main" disabled={reason.trim().length < 2} onClick={async () => { await act('/close', { reason }, 'Dossier classé.'); setClose(false) }}>Classer</B>}>
        <Pick label="Raison" value={reason} onChange={setReason} options={['Vendu par une autre agence', 'Vendu par le propriétaire', 'Le vendeur ne vend plus', 'Prix trop élevé', 'Mandat non signé', 'Autre']} />
      </Modal>
    </>
  )
}

function Documents({ d }: PageProps) {
  const [tab, setTab] = useState<'TRANSACTION' | 'COPRO' | 'RENTAL' | 'INVOICE'>('TRANSACTION')
  const pdf = usePdf()
  const docs: Array<[string, string, boolean]> = [['estimation', 'Avis de valeur', Boolean(d.estimate?.priceCents)], ['mandat', 'Mandat', Boolean(d.mandate?.number)], ['fiche-commerciale', 'Fiche commerciale', Boolean(d.property.kind)], ['fiche-nego', 'Fiche négociateur', true], ['affiche', 'Affiche vitrine', true], ['compromis', 'Compromis', Boolean(d.compromise?.createdAt)], ['fiche-liaison', 'Fiche de liaison notaire', Boolean(d.sellers.length)], ['honoraires', 'Note d’honoraires', Boolean(d.priceCents && d.data.mandate?.feesCents)]]
  return (
    <>
      <Card title="Dossier de vente">
        <Tabs label="Dossiers" value={tab} onChange={setTab} tabs={[['TRANSACTION', 'Transaction'], ['COPRO', 'Copropriété'], ['RENTAL', 'Gestion locative'], ['INVOICE', 'Factures']]} />
        <Files rows={d.files} category={tab} dealId={d.id} />
      </Card>
      <Card title="Documents préparés par Bailio">
        <ul className="list">{docs.map(([k, l, ok]) => <li key={k} className="item"><Icon d={I.doc} /><strong className="grow">{l}</strong><B sm disabled={!ok} onClick={() => pdf(`/deals/${d.id}/doc/${k}.pdf`)}>{ok ? 'Ouvrir' : 'Pas encore prêt'}</B></li>)}</ul>
      </Card>
    </>
  )
}

function Sent({ d }: PageProps) {
  const { compose } = useAgency()
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const rows = d.messages.filter((m) => (!kind || (kind === 'SMS' ? m.method === 'SMS' : m.method !== 'SMS' && m.kind === kind)) && `${m.to} ${m.subject}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <Card title="Messages envoyés" action={<B sm onClick={() => compose({ to: d.sellers, dealId: d.id })}><Icon d={I.mail} size={16} /> Écrire au vendeur</B>}>
      <div className="form"><Text label="Rechercher" w={6} value={q} onChange={setQ} /><Pick label="Type" w={6} value={kind} onChange={setKind} empty="Tous" options={[['MESSAGE', 'Message'], ['PROPOSAL', 'Proposition de bien'], ['REPORT', 'Compte rendu'], ['DOCUMENT', 'Document'], ['SMS', 'SMS']]} /></div>
      <Messages rows={rows} />
    </Card>
  )
}

function Repartition({ d }: PageProps) {
  const { me, refresh } = useAgency()
  const toast = useToast()
  const [rows, setRows] = useState<Json[]>(d.data.split ?? [])
  const total = Math.round(rows.reduce((s, l) => s + (l.percent ?? 0), 0) * 100) / 100
  const ht = d.fees?.feesHtCents ?? 0
  const set = (i: number, o: Json) => setRows(rows.map((r, j) => (j === i ? { ...r, ...o } : r)))
  const people = me.members.filter((m) => m.accepted).map((m) => [m.id, m.name] as [string, string])
  return (
    <Card title="Clés de répartition">
      <p className="muted">Qui touche quelle part des honoraires. Le total fait 100 %.</p>
      {rows.map((l, i) => (
        <div key={i} className="form">
          <Pick label="Conseiller" w={4} empty={null} value={l.memberId} onChange={(v) => set(i, { memberId: v })} options={people} />
          <Pick label="Il a" w={4} empty={null} value={l.side} onChange={(v) => set(i, { side: v })} options={[['ENTRY', 'rentré le mandat'], ['EXIT', 'trouvé l’acquéreur']]} />
          <Num label="Part" suffix="%" w={2} value={l.percent} onChange={(v) => set(i, { percent: v })} hint={ht && l.percent ? `${eur(Math.round((ht * l.percent) / 100))} HT` : undefined} />
          <div className="act" style={{ '--w': 2 } as React.CSSProperties}><B sm kind="ghost" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}>Retirer</B></div>
        </div>
      ))}
      <div className="row">
        <B onClick={() => setRows([...rows, { memberId: me.member!.id, side: 'EXIT', percent: Math.max(0, 100 - total) || null }])}>Ajouter une part</B>
        <strong className="num" style={{ color: total === 100 ? 'var(--green)' : 'var(--error)' }} role="status">Total : {String(total).replace('.', ',')} %</strong>
      </div>
      <div><B kind="main" disabled={total !== 100} onClick={async () => { await api(`/agence/deals/${d.id}/section/split`, { method: 'PUT', body: { value: rows } }); toast.show('Répartition enregistrée.'); refresh() }}>Enregistrer</B></div>
    </Card>
  )
}

// ── Vendeur, acquéreur, conformité ───────────────────────────────────────────

function Party({ d, side }: { d: Deal; side: 'sellers' | 'buyers' }) {
  const act = useAct(d)
  const q = useQuery()
  const people = d[side].map((r) => d.people.find((p) => p.id === r.id)).filter((p): p is ClientFull => Boolean(p))
  const [who, setWho] = useState(people[0]?.id ?? '')
  const [adding, setAdding] = useState(false)
  const cur = people.find((p) => p.id === who) ?? people[0]
  const tab = (q.get('onglet') || 'infos') as 'infos' | 'conformite'
  const word = side === 'sellers' ? 'vendeur' : 'acquéreur'
  const fixed = side === 'sellers' ? d.mandate?.signedAt : d.compromise?.signedAt
  const add = async (c: Ref | null) => {
    if (!c) return
    await act(`/${side}`, { clientId: c.id }, `${word[0].toUpperCase()}${word.slice(1)} ajouté.`)
    setWho(c.id)
    setAdding(false)
  }
  const toast = useToast()
  return (
    <>
      {people.length && !adding ? (
        <div className="row">
          {people.length > 1 ? <div className="chips">{people.map((p) => <button key={p.id} type="button" className="chip" aria-pressed={p.id === cur?.id} onClick={() => setWho(p.id)}>{p.name}</button>)}</div> : <h2 style={{ fontSize: 20 }}>{cur?.name}</h2>}
          {!fixed ? <><B sm onClick={() => setAdding(true)}>Ajouter un {word}</B><B sm kind="ghost" onClick={() => act(`/${side}/${cur!.id}`, undefined, 'Retiré du dossier.', 'DELETE')}>Retirer {cur?.name}</B></> : null}
        </div>
      ) : (
        <Card title={`Ajouter un ${word}`} action={people.length ? <B sm onClick={() => setAdding(false)}>Annuler</B> : null}>
          <ClientPick label="Chercher ou créer le client" value={null} onChange={(c) => void add(c).catch(toast.error)} exclude={[...d.sellers, ...d.buyers].map((x) => x.id)} />
        </Card>
      )}
      {cur && !adding ? (
        <>
          <Tabs label={`Fiche ${word}`} value={tab} onChange={(v) => q.put({ onglet: v })} tabs={[['infos', 'Informations'], ['conformite', d.data.kyc?.[cur.id]?.validatedAt ? 'Conformité ✓' : 'Conformité']]} />
          {tab === 'infos' ? <Card><ClientInfo key={cur.id} c={cur} /></Card> : <Conformity key={cur.id} d={d} c={cur} />}
        </>
      ) : null}
    </>
  )
}

function Conformity({ d, c }: { d: Deal; c: ClientFull }) {
  const { refresh } = useAgency()
  const act = useAct(d)
  const pdf = usePdf()
  const k = (d.data.kyc?.[c.id] ?? {}) as Json
  const { missing: _m, vigilance: _v, signature: _s, ...plainK } = k
  const a = useAuto<Json>(plainK, (v) => api(`/agence/deals/${d.id}/kyc/${c.id}`, { method: 'PUT', body: v }), refresh)
  const missing = (k.missing ?? []) as string[]
  const [sig, setSig] = useState<string | null>(k.signature ?? null)
  if (k.validatedAt) {
    const v = k.vigilance as { label: string; level: string; reasons: string[]; documents: string[] }
    return (
      <Card title="Questionnaire de conformité" action={<B sm onClick={() => pdf(`/deals/${d.id}/kyc/${c.id}.pdf`)}>Ouvrir le PDF</B>}>
        <Note tone={v.level === 'REINFORCED' ? 'warn' : 'ok'} title={v.label}>{v.reasons.length ? v.reasons.join('. ') : 'Aucun point particulier relevé.'} Validé le {day(k.validatedAt)} par {k.validatedBy}.</Note>
        <div><strong>À garder dans le dossier</strong><ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{v.documents.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <p className="small muted">Aide au classement. La décision et l’éventuelle déclaration à Tracfin vous reviennent.</p>
      </Card>
    )
  }
  return (
    <Card title="Questionnaire de conformité" action={a.status}>
      <p className="muted">Lutte contre le blanchiment : à remplir avec le client avant l’opération.</p>
      <Form fields={KYC} value={a.value} onChange={a.change} />
      <h3 style={{ fontSize: 16.5 }}>Signature du client</h3>
      <p className="small">{c.name} certifie l’exactitude de ses réponses.</p>
      <SignaturePad value={sig} onChange={setSig} label={`Signature de ${c.name}`} />
      {missing.length ? <Note tone="warn" title="Il manque encore">{missing.join(', ')}.</Note> : null}
      <div><B kind="main" disabled={!sig} onClick={async () => { await a.flush(); await act(`/kyc/${c.id}`, { signature: sig }, undefined, 'PUT'); await act(`/kyc/${c.id}/validate`, {}, 'Questionnaire validé.') }}>Valider le questionnaire</B></div>
    </Card>
  )
}

const Vendeur = ({ d }: PageProps) => <Party d={d} side="sellers" />
const Acquereur = ({ d }: PageProps) => <Party d={d} side="buyers" />

function Profil({ d }: PageProps) {
  const a = useSection<Json>(d, 'sellerProfile', d.data.sellerProfile ?? {})
  return <Card title="Le projet du vendeur" action={a.status}><Form fields={SELLER_PROFILE} value={a.value} onChange={a.change} /></Card>
}

// ── Le bien ──────────────────────────────────────────────────────────────────

function Bien({ d }: PageProps) {
  const a = useSection<Json[]>(d, 'lots', d.data.lots)
  const q = useQuery()
  const [cur, setCur] = useState<string>(d.data.lots.find((l: Json) => l.main)?.id ?? d.data.lots[0].id)
  const lots = a.value
  const lot = lots.find((l) => l.id === cur) ?? lots[0]
  const set = (v: Json) => a.change(lots.map((l) => (l.id === lot.id ? v : l)))
  const tab = (q.get('onglet') || 'adresse') as 'adresse' | 'details' | 'pieces' | 'visite'
  const list = (k: 'rooms' | 'outdoors', types: string[], title: string) => {
    const rows = (lot[k] ?? []) as Json[]
    const upd = (i: number, o: Json) => set({ ...lot, [k]: rows.map((r, j) => (j === i ? { ...r, ...o } : r)) })
    return (
      <Card title={title} action={k === 'rooms' && rows.length ? <span className="num muted">{Math.round(rows.reduce((s, r) => s + (r.surface ?? 0), 0) * 10) / 10} m² au total</span> : null}>
        {rows.map((r, i) => (
          <div key={i} className="form">
            <Pick label="Pièce" w={3} value={r.type} onChange={(v) => upd(i, { type: v })} options={types} />
            <Num label="Surface" suffix="m²" w={2} half value={r.surface} onChange={(v) => upd(i, { surface: v })} />
            {k === 'rooms' ? <Text label="Étage" w={2} half value={r.floor} onChange={(v) => upd(i, { floor: v })} /> : null}
            <Pick label="Exposition" w={2} value={r.facing} onChange={(v) => upd(i, { facing: v })} options={FACING} empty="–" />
            <Text label="Note" w={k === 'rooms' ? 2 : 4} value={r.note} onChange={(v) => upd(i, { note: v })} />
            <div className="act" style={{ '--w': 1 } as React.CSSProperties}><B icon kind="ghost" label={`Retirer ${r.type || 'la ligne'}`} onClick={() => set({ ...lot, [k]: rows.filter((_, j) => j !== i) })}><Icon d={I.trash} /></B></div>
          </div>
        ))}
        <div className="chips">{types.slice(0, k === 'rooms' ? 8 : 9).map((t) => <button key={t} type="button" className="chip" onClick={() => set({ ...lot, [k]: [...rows, { type: t }] })}>+ {t}</button>)}</div>
      </Card>
    )
  }
  return (
    <>
      <div className="row">
        <div className="chips">{lots.map((l) => <button key={l.id} type="button" className="chip" aria-pressed={l.id === lot.id} onClick={() => setCur(l.id)}>{l.main ? 'Bien principal' : `${kindName(l.kind)} vendu avec`}</button>)}</div>
        <B sm onClick={() => { const n = { id: uid(), main: false, kind: 'PARKING', address: { ...lots[0].address }, features: {}, rooms: [], outdoors: [] }; a.change([...lots, n]); setCur(n.id) }}><Icon d={I.plus} size={16} /> Ajouter un lot</B>
        {!lot.main ? <B sm kind="ghost" onClick={() => { a.change(lots.filter((l) => l.id !== lot.id)); setCur(lots.find((l) => l.main)!.id) }}>Retirer ce lot</B> : null}
        <span style={{ marginLeft: 'auto' }}>{a.status}</span>
      </div>
      <Tabs label="Fiche du bien" value={tab} onChange={(v) => q.put({ onglet: v })} tabs={[['adresse', 'Adresse'], ['details', 'Caractéristiques'], ['pieces', 'Composition'], ['visite', 'Consignes de visite']]} />
      {tab === 'adresse' ? <Card><Choice label="Type" value={lot.kind} onChange={(v) => v && set({ ...lot, kind: v })} options={KINDS} /><Form fields={ADDRESS} value={lot} onChange={set} /></Card> : null}
      {tab === 'details' ? <Card><Form fields={FEATURES} value={lot} onChange={set} /></Card> : null}
      {tab === 'pieces' ? <>{lot.kind !== 'PARKING' && lot.kind !== 'LAND' ? list('rooms', ROOMS, 'Pièces') : null}{list('outdoors', OUTDOORS, 'Extérieurs et annexes')}</> : null}
      {tab === 'visite' ? <Card><Text label="Accès, clés, code, chien, horaires" rows={6} value={lot.instructions} onChange={(v) => set({ ...lot, instructions: v })} max={3000} hint="Reste interne : repris dans la fiche négociateur, jamais dans l’annonce." /></Card> : null}
    </>
  )
}

function Photos({ d }: PageProps) {
  const { refresh } = useAgency()
  const confirm = useConfirm()
  const a = useSection<string[]>(d, 'photos', d.data.photos ?? [])
  const move = (i: number, to: number) => { const v = [...a.value]; v.splice(to, 0, ...v.splice(i, 1)); a.change(v) }
  return (
    <Card title={`Photos${a.value.length ? ` (${a.value.length})` : ''}`} action={<Upload photos main={!a.value.length} category="PHOTO" dealId={d.id} label="Ajouter des photos" onDone={() => void a.flush().then(refresh)} />}>
      {!a.value.length ? <Empty title="Aucune photo"><p className="muted">La première servira de photo principale.</p></Empty> : (
        <div className="photos">
          {a.value.map((p, i) => (
            <div key={p} className="photo">
              <Photo id={p} alt={`Photo ${i + 1}`}>{i === 0 ? <span className="pill pill--dark" style={{ position: 'absolute', left: 8, top: 8, zIndex: 1 }}>Principale</span> : null}</Photo>
              <div className="photo__bar">
                <B sm icon kind="ghost" label={`Avancer la photo ${i + 1}`} disabled={i === 0} onClick={() => move(i, i - 1)}><Icon d="M19 12H5M11 6l-6 6 6 6" size={16} /></B>
                {i > 0 ? <B sm kind="ghost" label={`Mettre la photo ${i + 1} en principale`} onClick={() => move(i, 0)}>Principale</B> : <span />}
                <B sm icon kind="ghost" label={`Reculer la photo ${i + 1}`} disabled={i === a.value.length - 1} onClick={() => move(i, i + 1)}><Icon d="M5 12h14M13 6l6 6-6 6" size={16} /></B>
                <B sm icon kind="ghost" label={`Supprimer la photo ${i + 1}`} onClick={async () => { if (!(await confirm({ title: 'Supprimer cette photo ?', text: 'Elle est retirée de la fiche et de l’annonce.', confirm: 'Supprimer' }))) return; await a.flush(); await api(`/agence/files/${p}`, { method: 'DELETE' }); refresh() }}><Icon d={I.trash} size={16} /></B>
              </div>
            </div>
          ))}
        </div>
      )}
      {a.status}
    </Card>
  )
}

// ── Estimation et mandat ─────────────────────────────────────────────────────

interface Market { total: number; result: { count: number; radius: number | null; minCents: number; midCents: number; maxCents: number; comparables: Json[] } | null }

function Range({ e }: { e: Json }) {
  if (!e.minCents || !e.maxCents) return null
  const lo = Math.min(e.minCents, e.priceCents ?? e.minCents) * 0.96
  const hi = Math.max(e.maxCents, e.priceCents ?? e.maxCents) * 1.04
  const at = (v: number) => `${Math.min(93, Math.max(7, ((v - lo) / (hi - lo)) * 100))}%`
  return (
    <div className="range num" role="img" aria-label={`Fourchette du marché : de ${eur(e.minCents)} à ${eur(e.maxCents)}${e.priceCents ? `, prix conseillé ${eur(e.priceCents)}` : ''}`}>
      {[e.minCents, e.midCents, e.maxCents].filter(Boolean).map((v, i) => <span key={i} style={{ left: at(v), top: 18, color: 'var(--inkSoft)' }} className={i === 1 ? 'hide-md' : undefined}>{eur(v)}</span>)}
      {[e.minCents, e.midCents, e.maxCents].filter(Boolean).map((v, i) => <i key={`i${i}`} style={{ left: at(v) }} />)}
      {e.priceCents ? <><i className="pick" style={{ left: at(e.priceCents) }} /><span style={{ left: at(e.priceCents), top: -34, color: 'var(--accentInk)' }}>{eur(e.priceCents)}</span></> : null}
    </div>
  )
}

function Estimation({ d, go }: PageProps) {
  const { compose, plan, me } = useAgency()
  const pdf = usePdf()
  const toast = useToast()
  const q = useQuery()
  const a = useSection<Json>(d, 'estimate', d.data.estimate ?? {})
  const tab = (q.get('onglet') || 'synthese') as string
  const e = a.value
  const set = (o: Json) => a.change({ date: isoDay(), ...e, ...o })
  const comps = (e.comparables ?? []) as Json[]
  const market = async () => {
    const r = await api<Market>(`/agence/deals/${d.id}/market`, { timeout: 60_000 })
    if (!r.result) return toast.show(`Pas assez de ventes comparables dans la commune (${r.total} ventes lues). Ajoutez les vôtres.`, 'error')
    const { minCents, midCents, maxCents, count, radius, comparables } = r.result
    set({ minCents, midCents, maxCents, count, radius, comparables: [...comps.filter((c) => c.own), ...comparables], date: isoDay() })
    toast.show(`${count} ventes comparables trouvées.`)
  }
  const rdv = d.visits.filter((v) => v.kind === 'ESTIMATE')
  const reviews = (me.agency!.data.reviews ?? []) as Json[]
  return (
    <>
      <Tabs label="Estimation" value={tab} onChange={(v) => q.put({ onglet: v })} tabs={[['synthese', 'Synthèse'], ['rdv', 'Rendez-vous'], ['ventes', 'Biens similaires'], ['diagnostics', 'Diagnostics à prévoir'], ['documents', 'Documents'], ['avis', 'Avis clients']]} />
      {tab === 'synthese' ? (
        <Card title="Prix de vente" action={a.status}>
          <div className="row"><B onClick={market}><Icon d={I.chart} /> {comps.length ? 'Relire les ventes réelles' : 'Chercher les ventes réelles autour'}</B><span className="small muted">{e.count ? `${e.count} ventes ${e.radius ? `à moins de ${e.radius >= 1000 ? `${e.radius / 1000} km` : `${e.radius} m`}` : 'dans la commune'}` : 'Fichier public des ventes de l’État'}</span></div>
          <Range e={e} />
          <div className="form">
            <Num label="Prix conseillé" money w={4} value={e.priceCents} onChange={(v) => set({ priceCents: v })} hint={e.priceCents && d.property.surface ? `${eur(Math.round(e.priceCents / d.property.surface))} par m²` : undefined} />
            <Num label="Bas de fourchette" money w={3} value={e.minCents} onChange={(v) => set({ minCents: v })} />
            <Num label="Haut de fourchette" money w={3} value={e.maxCents} onChange={(v) => set({ maxCents: v })} />
            <Text label="Date" type="date" w={2} value={e.date} onChange={(v) => set({ date: v })} />
            <Text label="Pourquoi ce prix" w={12} rows={5} value={e.reason} onChange={(v) => set({ reason: v })} max={3000} hint="Repris dans l’avis de valeur remis au vendeur." />
          </div>
          <div className="row">
            <B onClick={async () => { await a.flush(); await pdf(`/deals/${d.id}/doc/estimation.pdf`) }}><Icon d={I.doc} /> Avis de valeur</B>
            <B disabled={!d.sellers.length || !e.priceCents} onClick={async () => { await a.flush(); compose({ to: d.sellers, dealId: d.id, kind: 'DOCUMENT', attach: 'estimation', subject: 'L’estimation de votre bien', body: 'Bonjour {client},\n\nVoici l’estimation de votre bien, {bien}. Je reste à votre disposition pour en parler.\n\nBien à vous,\n{conseiller}' }) }}><Icon d={I.mail} /> Envoyer au vendeur</B>
            {e.priceCents && !d.mandate?.signedAt ? <B kind="main" onClick={async () => { await a.flush(); go('mandat') }}>Préparer le mandat</B> : null}
          </div>
        </Card>
      ) : tab === 'rdv' ? (
        <Card title="Rendez-vous d’estimation" action={<B sm onClick={() => plan({ kind: 'ESTIMATE', dealId: d.id, client: d.sellers[0] })}>Planifier</B>}>{rdv.length ? rdv.map((v) => <ApptRow key={v.id} a={v} showDeal={false} />) : <p className="muted">Aucun rendez-vous.</p>}</Card>
      ) : tab === 'ventes' ? (
        <Card title="Biens similaires vendus" action={a.status}>
          {comps.length ? (
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Ventes comparables"><table className="t"><thead><tr><th scope="col">Date</th><th scope="col">Adresse</th><th scope="col">Surface</th><th scope="col">Prix</th><th scope="col">Au m²</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{comps.map((c, i) => <tr key={i}><td className="num">{day(c.date)}</td><td>{c.address}{c.distance ? <span className="muted small"> à {Math.round(c.distance)} m</span> : null}{c.own ? <> <Pill tone="fir">Ajouté</Pill></> : null}</td><td className="num">{c.surface} m²</td><td className="r">{eur(c.priceCents)}</td><td className="r">{eur(Math.round(c.priceCents / c.surface))}</td><td><B sm icon kind="ghost" label={`Écarter ${c.address}`} onClick={() => a.change({ ...e, comparables: comps.filter((_, j) => j !== i) })}><Icon d={I.close} size={15} /></B></td></tr>)}</tbody></table></div>
          ) : <p className="muted">Lancez la recherche des ventes réelles depuis la synthèse.</p>}
          <OwnSale add={(c) => set({ comparables: [c, ...comps] })} />
        </Card>
      ) : tab === 'diagnostics' ? (
        <Card title="Diagnostics à prévoir">
          <ul className="list">{d.neededDiagnostics.map((x) => <li key={x.type} className="item"><Icon d={I.shield} /><span className="grow"><strong className="t">{x.label}</strong><span className="s">{x.why}</span></span></li>)}</ul>
          <Text label="Devis reçu du diagnostiqueur" value={e.diagnosticQuote} onChange={(v) => set({ diagnosticQuote: v })} hint="Nom et montant" />
          <B sm onClick={() => go('diagnostics')}>Suivre les diagnostics</B>
        </Card>
      ) : tab === 'documents' ? <Card title="Documents"><Files rows={d.files} category="TRANSACTION" dealId={d.id} /></Card> : (
        <Card title="Avis clients">
          {reviews.length ? <ul className="list">{reviews.map((r, i) => <li key={i} style={{ padding: '10px 0' }}><p>« {r.text} »</p><span className="small muted">{r.name}</span></li>)}</ul> : <p className="muted">Aucun avis enregistré.</p>}
          <p className="small muted">Les quatre premiers figurent dans l’avis de valeur. Uniquement de vrais avis, avec l’accord de leur auteur.</p>
          <div><B sm to="/agence/reglages?onglet=agence#avis">Gérer les avis</B></div>
        </Card>
      )}
    </>
  )
}

function OwnSale({ add }: { add: (c: Json) => void }) {
  const [v, setV] = useState<Json>({ date: isoDay() })
  const set = (k: string) => (x: unknown) => setV({ ...v, [k]: x })
  return (
    <div className="form">
      <h3 className="sub">Ajouter une vente que vous connaissez</h3>
      <Text label="Date" type="date" w={3} value={v.date} onChange={set('date')} />
      <Text label="Adresse" w={4} value={v.address} onChange={set('address')} />
      <Num label="Surface" suffix="m²" w={2} value={v.surface} onChange={set('surface')} />
      <Num label="Prix" money w={3} value={v.priceCents} onChange={set('priceCents')} />
      <div><B sm disabled={!v.address || !v.surface || !v.priceCents} onClick={() => { add({ ...v, own: true }); setV({ date: isoDay() }) }}>Ajouter</B></div>
    </div>
  )
}

/** Signature papier : date, puis l'exemplaire signé si on l'a. */
function Signed({ title, action, submit, d, close, category = 'TRANSACTION', children }: { title: string; action: string; submit: (date: string, fileId: string | null) => Promise<unknown>; d: Deal; close: () => void; category?: string; children?: ReactNode }) {
  const [date, setDate] = useState(isoDay())
  const [file, setFile] = useState<{ id: string; name: string } | null>(null)
  return (
    <Modal open onClose={close} title={title} actions={<B kind="main" onClick={() => submit(date, file?.id ?? null)}>{action}</B>}>
      <Text label="Signé le" type="date" value={date} onChange={setDate} />
      <div className="field"><span className="lab">Exemplaire signé (facultatif)</span>{file ? <strong>{file.name}</strong> : <Upload category={category} dealId={d.id} label="Joindre le document" onDone={(f) => setFile(f[0])} />}</div>
      {children}
    </Modal>
  )
}

function Mandat({ d, go }: PageProps) {
  const { me, compose } = useAgency()
  const pdf = usePdf()
  const act = useAct(d)
  const toast = useToast()
  const m = (d.data.mandate ?? {}) as Json
  const a = useSection<Json>(d, 'mandate', { type: 'SIMPLE', months: 3, feesPayer: 'SELLER', priceCents: d.estimate?.priceCents ?? null, ...m })
  const [sign, setSign] = useState(false)
  const [amend, setAmend] = useState<Json | null>(null)
  const v = a.value
  const set = (k: string) => (x: unknown) => a.change({ ...v, [k]: x })
  const ttc = v.feesCents ?? 0
  const rate = v.priceCents ? Math.round((ttc / (v.feesPayer === 'BUYER' ? v.priceCents - ttc : v.priceCents)) * 10_000) / 100 : 0
  const scale = ((me.agency!.data.scale ?? []) as Json[]).slice().sort((x, y) => (x.upToCents ?? Infinity) - (y.upToCents ?? Infinity)).find((r) => !r.upToCents || (v.priceCents ?? 0) <= r.upToCents)
  const ref = scale && v.priceCents ? (scale.fixedCents || (scale.percent ? Math.round((v.priceCents * scale.percent) / 100) : null)) : null
  const generate = async (open = true) => {
    a.change({ ...v })
    await a.flush()
    await act('/mandate/generate')
    if (open) await pdf(`/deals/${d.id}/doc/mandat.pdf`)
  }
  if (m.signedAt) {
    const last = (m.amendments ?? []) as Json[]
    return (
      <Card title={`Mandat n° ${m.number}`} action={<Pill tone="green">Signé le {day(m.signedAt)}</Pill>}>
        <table className="t"><tbody>
          {[['Type', { SIMPLE: 'Simple', EXCLUSIVE: 'Exclusif', SEMI: 'Semi-exclusif' }[m.type as string]], ['Prix de vente', eur(d.priceCents)], ['Honoraires TTC', `${eur(m.feesCents)}, à la charge ${m.feesPayer === 'BUYER' ? 'de l’acquéreur' : 'du vendeur'}`], ['Honoraires HT, pour l’agence', eurc(d.fees?.feesHtCents)], ['Net vendeur', eur(d.fees?.netCents)], ['Fin du mandat', day(d.dates.end)], ['Fin de l’exclusivité', day(d.dates.exclusivityEnd)], ...last.map((x) => [`Avenant du ${day(x.date)}`, `nouveau prix ${eur(x.priceCents)}`])].filter(([, x]) => x).map(([l, x]) => <tr key={l}><th scope="row" style={{ background: 'none' }}>{l}</th><td className="num">{x}</td></tr>)}
        </tbody></table>
        <div className="row">
          <B onClick={() => pdf(m.fileId ? `/files/${m.fileId}` : `/deals/${d.id}/doc/mandat.pdf`)}><Icon d={I.doc} /> {m.fileId ? 'Exemplaire signé' : 'Ouvrir le mandat'}</B>
          {['AVAILABLE', 'OFFER'].includes(d.status) ? <B onClick={() => setAmend({ date: isoDay(), priceCents: d.priceCents })}>Changer le prix par avenant</B> : null}
          {d.status === 'AVAILABLE' ? <B kind="main" onClick={() => go('annonce')}>Préparer l’annonce</B> : null}
        </div>
        <Modal open={Boolean(amend)} onClose={() => setAmend(null)} title="Avenant au mandat" actions={<B kind="main" onClick={async () => { await act('/mandate/amend', { date: amend!.date, priceCents: amend!.priceCents ?? 0 }, 'Avenant enregistré.'); setAmend(null); await pdf(`/deals/${d.id}/doc/mandat.pdf`) }}>Enregistrer l’avenant</B>}>
          <p>Faites signer l’avenant au vendeur. Le mandat reprend le nouveau prix.</p>
          <div className="form"><Text label="Signé le" type="date" w={6} value={amend?.date} onChange={(x) => setAmend({ ...amend, date: x })} /><Num label="Nouveau prix" money w={6} value={amend?.priceCents} onChange={(x) => setAmend({ ...amend, priceCents: x })} /></div>
        </Modal>
      </Card>
    )
  }
  return (
    <Card title={m.number ? `Mandat n° ${m.number}` : 'Mandat'} action={a.status}>
      <Choice label="Type de mandat" value={v.type} onChange={(x) => x && set('type')(x)} options={[['SIMPLE', 'Simple'], ['SEMI', 'Semi-exclusif'], ['EXCLUSIVE', 'Exclusif']]} />
      <div className="form">
        <Num label="Prix de vente" money w={4} value={v.priceCents} onChange={set('priceCents')} hint={d.estimate?.priceCents ? `Estimé à ${eur(d.estimate.priceCents)}` : 'Honoraires compris'} />
        <Num label="Honoraires TTC" money w={4} value={v.feesCents} onChange={set('feesCents')} hint={rate ? `Soit ${String(rate).replace('.', ',')} % du prix` : undefined} />
        <Num label="Ou en pourcentage" suffix="%" w={2} value={rate || null} onChange={(x) => x !== null && v.priceCents && set('feesCents')(v.feesPayer === 'BUYER' ? Math.round(v.priceCents - v.priceCents / (1 + x / 100)) : Math.round((v.priceCents * x) / 100))} />
        <div className="act" style={{ '--w': 2 } as React.CSSProperties}>{ref ? <B sm onClick={() => set('feesCents')(ref)}>Barème : {eur(ref)}</B> : <Link className="small" to="/agence/reglages?onglet=bareme">Créer mon barème</Link>}</div>
        <Choice label="Honoraires payés par" w={6} value={v.feesPayer} onChange={(x) => x && set('feesPayer')(x)} options={[['SELLER', 'Le vendeur'], ['BUYER', 'L’acquéreur']]} />
        <Num label="Durée" suffix="mois" w={3} value={v.months} onChange={set('months')} />
        <Num label="Marge de négociation" money w={3} value={v.negotiableCents} onChange={set('negotiableCents')} hint="Reste interne" />
        <Text label="Diffusion prévue" w={8} value={v.media} onChange={set('media')} placeholder="Site, portails, vitrine, fichier d’acquéreurs" />
        <Text label="Fait à" w={4} value={v.place} onChange={set('place')} />
        <Text label="Conditions particulières" w={12} rows={2} value={v.special} onChange={set('special')} max={3000} />
        <Tick label="Signé hors de l’agence, chez le vendeur par exemple" checked={Boolean(v.offPremises)} onChange={set('offPremises')} />
      </div>
      {v.offPremises ? <Note title="14 jours de rétractation">Le mandat le mentionne. Remettez aussi le formulaire de rétractation au vendeur.</Note> : null}
      {v.priceCents ? <Note title={`Le vendeur reçoit ${eur(v.priceCents - ttc)}`}>Pour l’agence : {eurc(Math.round(ttc / 1.2))} hors taxes, TVA {eurc(ttc - Math.round(ttc / 1.2))}.</Note> : null}
      {!me.agency!.data.modelsReviewed ? <p className="small muted">Modèle à faire relire par un professionnel du droit avant signature. Une fois relu, cochez-le dans les réglages de l’agence.</p> : null}
      <div className="row">
        <B kind={m.number ? undefined : 'main'} onClick={() => generate()}><Icon d={I.doc} /> {m.number ? 'Ouvrir le mandat' : 'Préparer le mandat'}</B>
        {m.number ? <><B disabled={!d.sellers.length} onClick={async () => { await generate(false); compose({ to: d.sellers, dealId: d.id, kind: 'DOCUMENT', attach: 'mandat', subject: 'Votre mandat de vente', body: 'Bonjour {client},\n\nVoici le mandat de vente de votre bien, {bien}, à relire avant notre signature.\n\nBien à vous,\n{conseiller}' }) }}>Envoyer pour relecture</B><B kind="main" onClick={async () => { await generate(false); setSign(true) }}>Le mandat est signé</B></> : null}
      </div>
      {sign ? <Signed title="Mandat signé" action="Enregistrer la signature" d={d} close={() => setSign(false)} submit={async (date, fileId) => { await act('/mandate/sign', { date, fileId }); setSign(false); toast.show('Mandat signé. Le bien est disponible.') }} /> : null}
    </Card>
  )
}

// ── Commercialiser ───────────────────────────────────────────────────────────

function Acquereurs({ d }: PageProps) {
  const { compose, version, plan, me } = useAgency()
  const { data, error } = useApi<Array<{ id: string; name: string; email: string | null; phone: string | null; memberId: string; investor: boolean; consent: boolean; search: string; sentAt: string | null }>>(`/agence/deals/${d.id}/matches`, version)
  const [sel, setSel] = useState<string[]>([])
  const [only, setOnly] = useState<string[]>([])
  if (!data) return error ? <Note tone="warn" title="Liste indisponible">{error}</Note> : <Loader />
  const rows = data.filter((c) => (!only.includes('new') || !c.sentAt) && (!only.includes('inv') || c.investor))
  const ok = rows.filter((c) => c.email && c.consent)
  const send = (list: typeof rows) => compose({ to: list, dealId: d.id, kind: 'PROPOSAL', subject: `Un bien pour vous à ${d.property.city}`, body: `Bonjour {client},\n\nUn bien correspond à votre recherche : ${d.property.kindLabel.toLowerCase()}${d.property.surface ? ` de ${d.property.surface} m²` : ''} à ${d.property.city}, ${eur(d.priceCents)}.\n\nVoulez-vous le visiter ? Répondez à ce message.\n\nBien à vous,\n{conseiller}` })
  return (
    <Card title={`${data.length} acquéreur${data.length > 1 ? 's' : ''} pour ce bien`} action={ok.length ? <B kind="main" sm onClick={() => send(sel.length ? ok.filter((c) => sel.includes(c.id)) : ok)}><Icon d={I.mail} size={16} /> Proposer à {sel.length || ok.length}</B> : null}>
      {data.length ? <Choice label="Afficher seulement" multi value={only} onChange={setOnly} options={[['new', 'Jamais contactés'], ['inv', 'Investisseurs']]} /> : null}
      {rows.length ? <ul className="list">{rows.map((c) => (
        <li key={c.id} className="item" style={{ flexWrap: 'wrap' }}>
          <label className="check"><input type="checkbox" aria-label={`Choisir ${c.name}`} disabled={!c.email || !c.consent} checked={sel.includes(c.id)} onChange={() => setSel(sel.includes(c.id) ? sel.filter((x) => x !== c.id) : [...sel, c.id])} /></label>
          <span className="grow" style={{ minWidth: 180 }}><Link to={`/agence/clients/${c.id}`}><strong>{c.name}</strong></Link><span className="s">{c.search} · suivi par {memberName(me, c.memberId)}</span></span>
          {c.sentAt ? <Pill tone="fir">Proposé le {day(c.sentAt)}</Pill> : null}
          {!c.consent ? <Pill>Ne pas démarcher</Pill> : !c.email ? <Pill>Sans email</Pill> : null}
          {c.phone ? <B sm href={`tel:${c.phone.replace(/\s/g, '')}`}>Appeler</B> : null}
          <B sm onClick={() => plan({ kind: 'VISIT', dealId: d.id, client: c })}>Planifier une visite</B>
        </li>
      ))}</ul> : <Empty title="Personne pour l’instant"><p className="muted">Notez la recherche de vos acquéreurs dans leur fiche : Bailio les rapproche seul.</p></Empty>}
    </Card>
  )
}

function Diagnostics({ d }: PageProps) {
  const pdf = usePdf()
  const a = useSection<Json[]>(d, 'diagnostics', d.data.diagnostics ?? [])
  const rows = a.value
  const upd = (i: number, o: Json) => a.change(rows.map((r, j) => (j === i ? { ...r, ...o } : r)))
  const missing = d.neededDiagnostics.filter((n) => !rows.some((r) => r.type === n.type))
  const label = (t: string) => d.diagnosticTypes.find((x) => x.type === t)?.label ?? t
  const add = (list: Array<{ type: string }>, o: Json = {}) => a.change([...rows, ...list.map((x) => ({ id: uid(), type: x.type, label: label(x.type), ...o }))])
  return (
    <>
      {missing.length ? <Card title="À prévoir pour ce bien">
        <ul className="list">{missing.map((x) => <li key={x.type} className="item"><span className="grow"><strong className="t">{x.label}</strong><span className="s">{x.why}</span></span><B sm onClick={() => add([x])}>Suivre</B></li>)}</ul>
        <div><B onClick={() => add(missing, { orderedAt: isoDay() })}>Tout noter comme commandé</B></div>
      </Card> : null}
      <Card title="Diagnostics suivis" action={a.status}>
        {rows.map((r, i) => (
          <div key={r.id ?? i} className="form">
            <div style={{ '--w': 3 } as React.CSSProperties}><strong>{r.label}</strong><br />{r.doneAt ? <Pill tone={r.until && r.until < isoDay() ? 'error' : 'green'}>{r.until ? (r.until < isoDay() ? 'Expiré' : `Valable jusqu’au ${day(r.until)}`) : 'Réalisé'}</Pill> : <Pill>{r.orderedAt ? 'Commandé' : 'À commander'}</Pill>}</div>
            <Text label="Commandé le" type="date" w={2} half value={r.orderedAt} onChange={(v) => upd(i, { orderedAt: v })} />
            <Text label="Réalisé le" type="date" w={2} half value={r.doneAt} onChange={(v) => upd(i, { doneAt: v, until: null })} />
            <Text label="Diagnostiqueur" w={3} value={r.company} onChange={(v) => upd(i, { company: v })} />
            <div className="row act" style={{ '--w': 2 } as React.CSSProperties}>{r.fileId ? <B sm onClick={() => pdf(`/files/${r.fileId}`)}>Rapport</B> : <Upload category="TRANSACTION" dealId={d.id} label="Rapport" onDone={(f) => upd(i, { fileId: f[0].id })} />}<B sm icon kind="ghost" label={`Retirer ${r.label}`} onClick={() => a.change(rows.filter((_, j) => j !== i))}><Icon d={I.trash} size={16} /></B></div>
          </div>
        ))}
        {!rows.length ? <p className="muted">Aucun diagnostic suivi.</p> : null}
        <Pick label="Ajouter un autre diagnostic" value="" onChange={(v) => v && add([{ type: v }])} options={d.diagnosticTypes.filter((t) => !rows.some((r) => r.type === t.type)).map((t) => [t.type, t.label] as [string, string])} />
      </Card>
    </>
  )
}

const SERVICES = ['Photographe', 'Visite virtuelle', 'Home staging', 'Vidéo par drone', 'Plan', 'Ménage', 'Travaux', 'Déménagement', 'Autre']
function Prestations({ d }: PageProps) {
  const pdf = usePdf()
  const a = useSection<Json[]>(d, 'services', d.data.services ?? [])
  const rows = a.value
  const upd = (i: number, o: Json) => a.change(rows.map((r, j) => (j === i ? { ...r, ...o } : r)))
  return (
    <Card title="Prestations externes" action={a.status}>
      {rows.map((r, i) => (
        <div key={r.id ?? i} className="form">
          <Pick label="Prestation" w={3} value={r.kind} onChange={(v) => upd(i, { kind: v })} options={SERVICES} />
          <Text label="Prestataire" w={3} value={r.company} onChange={(v) => upd(i, { company: v })} />
          <Text label="Prévue le" type="date" w={2} half value={r.date} onChange={(v) => upd(i, { date: v })} />
          <Num label="Coût" money w={2} half value={r.costCents} onChange={(v) => upd(i, { costCents: v })} />
          <Pick label="État" w={2} empty={null} value={r.status ?? 'À commander'} onChange={(v) => upd(i, { status: v })} options={['À commander', 'Commandée', 'Faite', 'Payée']} />
          <div className="row" style={{ '--w': 12 } as React.CSSProperties}>{r.fileId ? <B sm onClick={() => pdf(`/files/${r.fileId}`)}>Facture</B> : <Upload category="INVOICE" dealId={d.id} label="Joindre la facture" onDone={(f) => upd(i, { fileId: f[0].id })} />}<B sm kind="ghost" onClick={() => a.change(rows.filter((_, j) => j !== i))}>Retirer</B></div>
        </div>
      ))}
      {!rows.length ? <p className="muted">Aucune prestation.</p> : null}
      <div className="chips">{SERVICES.map((k) => <button key={k} type="button" className="chip" onClick={() => a.change([...rows, { id: uid(), kind: k, status: 'À commander' }])}>+ {k}</button>)}</div>
    </Card>
  )
}

const PORTALS: Array<[string, string]> = [['Leboncoin', 'https://www.leboncoin.fr/deposer-une-annonce'], ['SeLoger', 'https://www.seloger.com'], ['Bien’ici', 'https://www.bienici.com'], ['Logic-Immo', 'https://www.logic-immo.com'], ['Facebook', 'https://www.facebook.com/marketplace/create'], ['Site de l’agence', '']]

function Annonce({ d }: PageProps) {
  const { me } = useAgency()
  const q = useQuery()
  const act = useAct(d)
  const toast = useToast()
  const pdf = usePdf()
  const a = useSection<Json>(d, 'ad', d.data.ad ?? {})
  const tab = (q.get('onglet') || 'texte') as 'texte' | 'photos' | 'portails'
  const v = a.value
  const all = (d.data.photos ?? []) as string[]
  const chosen = (v.photos ?? []) as string[]
  const portals = (v.portals ?? []) as Json[]
  const set = (o: Json) => a.change({ ...v, ...o })
  const full = [v.hook, v.description, ...d.legal.lines, `Réf. ${d.ref}`].filter(Boolean).join('\n\n')
  const draft = async () => {
    const r = await api<{ hook: string; description: string }>(`/agence/deals/${d.id}/ad/draft`)
    set(r)
    toast.show('Texte proposé. Relisez-le et complétez.')
  }
  const portal = (name: string, o: Json) => set({ portals: portals.some((p) => p.name === name) ? portals.map((p) => (p.name === name ? { ...p, ...o } : p)) : [...portals, { name, ...o }] })
  const ready = d.checks.every((c) => c.ok || c.label.startsWith('Au moins') || c.label.startsWith('Description'))
  return (
    <>
      <Card title={d.online ? 'Annonce en ligne' : 'Annonce'} action={a.status}>
        <ul className="list">{d.checks.map((c) => <li key={c.label} className="row" style={{ padding: '6px 0' }}><span aria-hidden style={{ color: c.ok ? 'var(--green)' : 'var(--accentInk)', fontWeight: 700, width: 16 }}>{c.ok ? '✓' : '!'}</span><span>{c.label}<span className="sr-only">{c.ok ? ', fait' : ', à faire'}</span></span></li>)}</ul>
        <div className="row">
          {d.adUrl ? <><B href={d.adUrl}><Icon d={I.link} /> Voir l’annonce</B><B onClick={() => navigator.clipboard.writeText(d.adUrl!).then(() => toast.show('Lien copié.'))}>Copier le lien</B><B onClick={() => act('/ad/unpublish', {}, 'Annonce retirée.')}>Retirer</B></>
            : me.hasEmail ? <B kind="main" disabled={!ready || d.status !== 'AVAILABLE' || d.offMarket} onClick={async () => { await a.flush(); await act('/ad/publish', {}, 'Annonce en ligne.') }}>Mettre en ligne</B>
              : <Note title="Ajoutez votre email pour publier">Les demandes des acquéreurs y arriveront. <Link to="/agence/reglages?onglet=moi">Ajouter mon email</Link></Note>}
          {d.offMarket ? <span className="muted">Vente discrète : pas d’annonce.</span> : null}
        </div>
      </Card>
      <Tabs label="Annonce" value={tab} onChange={(x) => q.put({ onglet: x })} tabs={[['texte', 'Texte'], ['photos', `Photos (${chosen.length})`], ['portails', 'Portails']]} />
      {tab === 'texte' ? (
        <Card>
          <div><B onClick={draft}><Icon d={I.spark} /> Proposer un texte d’après la fiche</B></div>
          <Text label="Accroche" value={v.hook} onChange={(x) => set({ hook: x })} max={250} hint={`${(v.hook ?? '').length} sur 250`} />
          <Text label="Description" rows={10} value={v.description} onChange={(x) => set({ description: x })} max={4000} hint={`${(v.description ?? '').length} caractères`} />
          <Note title="Mentions ajoutées automatiquement">{d.legal.lines.map((l) => <p key={l}>{l}</p>)}{d.legal.missing.length ? <p style={{ color: 'var(--accentInk)', fontWeight: 600 }}>Il manque {d.legal.missing.join(', ')}.</p> : null}</Note>
        </Card>
      ) : tab === 'photos' ? (
        <Card title="Photos de l’annonce, dans l’ordre">
          {!all.length ? <Empty title="Aucune photo dans le dossier"><B to={`/agence/ventes/${d.id}/photos`}>Ajouter des photos</B></Empty> : (
            <>
              <div className="row"><B sm onClick={() => set({ photos: all.slice(0, 30) })}>Toutes, dans l’ordre du dossier</B><B sm kind="ghost" onClick={() => set({ photos: [] })}>Aucune</B></div>
              <div className="photos">{all.map((p) => {
                const n = chosen.indexOf(p)
                return <button key={p} type="button" className="photo" aria-pressed={n >= 0} aria-label={n >= 0 ? `Photo ${n + 1} de l’annonce : retirer` : 'Ajouter à l’annonce'} style={{ padding: 0, borderWidth: 3, borderColor: n >= 0 ? 'var(--owner)' : 'transparent' }} onClick={() => set({ photos: n >= 0 ? chosen.filter((x) => x !== p) : [...chosen, p].slice(0, 30) })}><Photo id={p}>{n >= 0 ? <span className="pill pill--dark" style={{ position: 'absolute', left: 8, top: 8, zIndex: 1 }}>{n + 1}</span> : null}</Photo></button>
              })}</div>
            </>
          )}
        </Card>
      ) : (
        <Card title="Diffusion sur les portails">
          <p className="muted">Copiez l’annonce, collez-la sur le portail, puis notez-la en ligne ici.</p>
          <div className="row"><B onClick={() => navigator.clipboard.writeText(full).then(() => toast.show('Annonce copiée, mentions comprises.'))}>Copier l’annonce</B><B onClick={() => pdf(`/deals/${d.id}/doc/fiche-commerciale.pdf`)}>Fiche commerciale</B></div>
          <ul className="list">{PORTALS.map(([name, url]) => {
            const p = portals.find((x) => x.name === name) ?? {}
            return (
              <li key={name} className="item" style={{ flexWrap: 'wrap' }}>
                <strong style={{ width: 130 }}>{name}</strong>
                <div className="grow" style={{ minWidth: 200 }}><Text label={<span className="sr-only">Lien de l’annonce sur {name}</span>} value={p.url} onChange={(x) => portal(name, { url: x })} placeholder="Lien de l’annonce" max={500} /></div>
                {/^https?:\/\//.test(p.url ?? '') ? <B sm href={p.url}>Voir</B> : url ? <B sm href={url}>Déposer</B> : null}
                <B sm kind={p.online ? 'soft' : undefined} onClick={() => portal(name, p.online ? { online: false } : { online: true, since: isoDay() })}>{p.online ? `En ligne depuis le ${day(p.since)}` : 'Noter en ligne'}</B>
              </li>
            )
          })}</ul>
        </Card>
      )}
    </>
  )
}

function Affiche({ d }: PageProps) {
  const pdf = usePdf()
  const a = useSection<Json>(d, 'poster', d.data.poster ?? {})
  const v = a.value
  const set = (o: Json) => a.change({ ...v, ...o })
  const photos = (d.data.photos ?? []) as string[]
  const panels = (v.panels ?? []) as Json[]
  return (
    <>
      <Card title="Affiche de vitrine" action={a.status}>
        <Text label="Accroche" value={v.hook} onChange={(x) => set({ hook: x })} max={70} hint={`${(v.hook ?? '').length} sur 70. Vide : celle de l’annonce.`} />
        <Text label="Description" rows={3} value={v.description} onChange={(x) => set({ description: x })} max={150} hint={`${(v.description ?? '').length} sur 150`} />
        {photos.length ? <div className="field"><span className="lab">Photo</span><div className="photos">{photos.slice(0, 12).map((p, i) => <button key={p} type="button" className="photo" aria-pressed={v.photo === p} aria-label={`Photo ${i + 1}`} style={{ padding: 0, borderWidth: 3, borderColor: (v.photo ?? photos[0]) === p ? 'var(--owner)' : 'transparent' }} onClick={() => set({ photo: p })}><Photo id={p} /></button>)}</div></div> : null}
        <div className="form"><Text label="En vitrine depuis le" type="date" w={4} value={v.windowSince} onChange={(x) => set({ windowSince: x })} /><Pick label="Format" w={4} value={v.format} onChange={(x) => set({ format: x })} options={['A4', 'A3', 'Écran']} /></div>
        <div><B kind="main" onClick={async () => { await a.flush(); await pdf(`/deals/${d.id}/doc/affiche.pdf`) }}>Ouvrir l’affiche</B></div>
      </Card>
      <Card title="Panneaux">
        {panels.map((p, i) => <div key={i} className="form"><Text label="Posé le" type="date" w={3} value={p.date} onChange={(x) => set({ panels: panels.map((y, j) => (j === i ? { ...y, date: x } : y)) })} /><Text label="Lieu" w={5} value={p.place} onChange={(x) => set({ panels: panels.map((y, j) => (j === i ? { ...y, place: x } : y)) })} /><Text label="Retiré le" type="date" w={3} value={p.removedAt} onChange={(x) => set({ panels: panels.map((y, j) => (j === i ? { ...y, removedAt: x } : y)) })} /><div className="act" style={{ '--w': 1 } as React.CSSProperties}><B icon kind="ghost" label="Supprimer ce panneau" onClick={() => set({ panels: panels.filter((_, j) => j !== i) })}><Icon d={I.trash} /></B></div></div>)}
        <div><B onClick={() => set({ panels: [...panels, { date: isoDay(), place: '' }] })}>Ajouter un panneau</B></div>
      </Card>
    </>
  )
}

function CompteRendu({ d }: PageProps) {
  const { me, version } = useAgency()
  const act = useAct(d)
  const confirm = useConfirm()
  const a = useSection<Json>(d, 'report', d.data.report ?? {})
  const { data, reload } = useApi<{ text: string }>(`/agence/deals/${d.id}/report`, version)
  const sent = (d.data.report?.sent ?? []) as Json[]
  const to = d.people.filter((p) => d.sellers.some((s) => s.id === p.id) && p.email)
  return (
    <>
      <Card title="Compte rendu au vendeur" action={a.status}>
        <Text label="Votre mot, ajouté au compte rendu" rows={4} value={a.value.note} onChange={(v) => a.change({ ...a.value, note: v })} max={2000} />
        <Tick label="Envoyer ensuite automatiquement à 14, 28, 60 et 90 jours du premier envoi" checked={a.value.auto !== false} onChange={(v) => a.change({ ...a.value, auto: v })} />
        <div className="row">
          <B onClick={async () => { await a.flush(); await reload() }}>Mettre l’aperçu à jour</B>
          {me.hasEmail ? <B kind="main" disabled={!to.length} onClick={async () => {
            await a.flush()
            if (await confirm({ title: `Envoyer à ${to.map((p) => p.name).join(' et ')} ?`, text: `Le compte rendu part par email.${a.value.auto !== false ? ' Les suivants partiront seuls.' : ''}` })) await act('/report/send', {}, 'Compte rendu envoyé.')
          }}>Envoyer</B> : <Link to="/agence/reglages?onglet=moi">Ajoutez votre email pour l’envoyer</Link>}
          {!to.length ? <span className="muted">Le vendeur n’a pas d’email.</span> : null}
        </div>
        {sent.length ? <p className="small muted">Envoyé : {sent.map((s) => day(s.at)).join(', ')}.</p> : null}
      </Card>
      <Card title="Aperçu"><p style={{ whiteSpace: 'pre-line' }}>{data?.text ?? 'Chargement…'}</p></Card>
    </>
  )
}

// ── Visites et offres ────────────────────────────────────────────────────────

function Visites({ d }: PageProps) {
  const { plan } = useAgency()
  const pdf = usePdf()
  const rows = d.visits
  const next = rows.filter((v) => !v.doneAt).reverse()
  const past = rows.filter((v) => v.doneAt)
  const dayRow = (v: (typeof rows)[number]) => <li key={v.id}><span className="small muted" style={{ display: 'block', paddingTop: 10 }}>{day(v.startsAt)}</span><ApptRow a={v} showDeal={false} /></li>
  return (
    <>
      <Card title="À venir" action={<div className="row"><B sm onClick={() => pdf(`/deals/${d.id}/doc/fiche-commerciale.pdf`)}>Fiche commerciale</B>{!['SOLD', 'CLOSED'].includes(d.status) ? <B kind="main" sm onClick={() => plan({ kind: 'VISIT', dealId: d.id })}>Planifier une visite</B> : null}</div>}>
        {next.length ? <ul className="list">{next.map(dayRow)}</ul> : <p className="muted">Aucune visite prévue.</p>}
      </Card>
      <Card title={`Faites (${past.length})`}>{past.length ? <ul className="list">{past.map(dayRow)}</ul> : <p className="muted">Aucune visite faite.</p>}</Card>
    </>
  )
}

function Offres({ d, go }: PageProps) {
  const { offer, refresh } = useAgency()
  const pdf = usePdf()
  const confirm = useConfirm()
  const toast = useToast()
  const decide = async (id: string, status: string, title: string, text: string) => {
    if (!(await confirm({ title, text, confirm: 'Confirmer' }))) return
    await api(`/agence/offers/${id}/decide`, { method: 'POST', body: { status } })
    toast.show('Offre mise à jour.')
    refresh()
  }
  return (
    <Card title="Offres" action={d.status === 'AVAILABLE' ? <B kind={d.offers.some((o) => o.status === 'PENDING') ? undefined : 'main'} sm onClick={() => offer(d.id)}>Noter une offre</B> : null}>
      {d.offers.length ? <ul className="list">{d.offers.map((o) => (
        <li key={o.id} style={{ padding: '14px 0' }} className="stack">
          <div className="row"><strong className="num" style={{ fontSize: 20 }}>{eur(o.amountCents)}</strong>{d.priceCents ? <span className="muted num">{o.amountCents === d.priceCents ? 'au prix' : `${o.amountCents < d.priceCents ? '−' : '+'} ${eur(Math.abs(d.priceCents - o.amountCents))}`}</span> : null}<Pill tone={OFFER_STATUS[o.status][1]}>{OFFER_STATUS[o.status][0]}</Pill></div>
          <p><Link to={`/agence/clients/${o.client.id}`}>{o.client.name}</Link>, le {day(o.createdAt)}{o.data.validUntil ? `, valable jusqu’au ${day(o.data.validUntil)}` : ''}{o.data.loanCents ? `, prêt de ${eur(o.data.loanCents)}` : ''}{o.data.contributionCents ? `, apport de ${eur(o.data.contributionCents)}` : ''}</p>
          {o.data.conditions ? <p className="small muted">{o.data.conditions}</p> : null}
          <div className="row">
            <B sm onClick={() => pdf(`/offers/${o.id}.pdf`)}>Lettre d’offre</B>
            {o.status === 'PENDING' ? <><B sm onClick={() => decide(o.id, 'REFUSED', 'Refuser cette offre ?', 'Le vendeur ne la retient pas.')}>Refusée</B><B sm kind="main" onClick={() => decide(o.id, 'ACCEPTED', `Accepter l’offre de ${eur(o.amountCents)} ?`, 'Le vendeur l’a acceptée. L’annonce est retirée et l’acquéreur rejoint le dossier.')}>Acceptée</B></> : null}
            {o.status === 'ACCEPTED' && !d.compromise ? <><B sm onClick={() => decide(o.id, 'WITHDRAWN', 'Retirer cette offre ?', 'Le bien redevient disponible.')}>L’acquéreur renonce</B><B sm kind="main" onClick={() => go('compromis')}>Préparer le compromis</B></> : null}
          </div>
        </li>
      ))}</ul> : <Empty title="Aucune offre"><p className="muted">Notez chaque offre reçue, même refusée : le vendeur doit les connaître.</p></Empty>}
    </Card>
  )
}

// ── Conclure ─────────────────────────────────────────────────────────────────

function CompromisPage({ d, go }: PageProps) {
  const { compose, me } = useAgency()
  const act = useAct(d)
  const pdf = usePdf()
  const c = (d.data.compromise ?? {}) as Json
  const a = useSection<Json>(d, 'compromise', c)
  const [sign, setSign] = useState(false)
  const [notify, setNotify] = useState<string | null>(null)
  const [cancel, setCancel] = useState<string | null>(null)
  const deed = useSection<Json>(d, 'deed', d.data.deed ?? {})
  if (!c.createdAt)
    return <Card title="Compromis"><p>Prix, honoraires et acquéreur viennent de l’offre acceptée. Vous relisez, puis vous imprimez.</p><div><B kind="main" onClick={() => act('/compromise/create', {}, 'Compromis préparé.')}>Préparer le compromis</B></div></Card>
  const signed = Boolean(c.signedAt)
  const v = a.value
  return (
    <>
      <Card title={signed ? 'Compromis signé' : 'Compromis à signer'} action={signed ? <Pill tone="green">Le {day(c.signedAt)}</Pill> : a.status}>
        {signed ? (
          <>
            <Note tone={c.notifiedAt ? 'ok' : 'warn'} title={c.notifiedAt ? `Rétractation ${c.coolingOffEnd < isoDay() ? 'terminée depuis le' : 'possible jusqu’au'} ${day(c.coolingOffEnd)}` : 'À notifier à l’acquéreur'}>{c.notifiedAt ? `Première présentation du recommandé le ${day(c.notifiedAt)}.` : 'Envoyez le compromis en recommandé avec avis de réception. Les 10 jours de rétractation partent du lendemain de sa première présentation.'}</Note>
            <div className="row">
              <B onClick={() => pdf(c.fileId ? `/files/${c.fileId}` : `/deals/${d.id}/doc/compromis.pdf`)}><Icon d={I.doc} /> {c.fileId ? 'Exemplaire signé' : 'Ouvrir le compromis'}</B>
              <B onClick={() => pdf(`/deals/${d.id}/doc/fiche-liaison.pdf`)}>Fiche de liaison notaire</B>
              {!c.notifiedAt ? <B kind="main" onClick={() => setNotify(isoDay())}>Le recommandé est présenté</B> : <B kind="main" onClick={() => go('conditions')}>Suivre les conditions</B>}
            </div>
          </>
        ) : (
          <>
            {!me.agency!.data.modelsReviewed ? <Note tone="warn" title="À faire relire avant signature">Ce modèle prépare le travail. Un notaire ou un avocat doit le valider.</Note> : null}
            <div className="form">
              <Num label="Prix de vente" money w={4} value={v.priceCents} onChange={(x) => a.change({ ...v, priceCents: x })} />
              <Num label="Honoraires TTC" money w={4} value={v.feesCents} onChange={(x) => a.change({ ...v, feesCents: x })} />
              <Text label="Acte prévu au plus tard le" type="date" w={4} value={deed.value.expectedAt} onChange={(x) => deed.change({ ...deed.value, expectedAt: x })} />
            </div>
            <Form value={v} onChange={a.change} fields={[
              { k: 'f1', l: 'Financement', t: 'title' },
              { k: 'financing.contributionCents', l: 'Apport', t: 'money' }, { k: 'financing.loanCents', l: 'Prêt demandé', t: 'money' }, { k: 'financing.years', l: 'Durée', t: 'num', s: 'ans' }, { k: 'financing.maxRate', l: 'Taux maximum', t: 'num', s: '%' },
              { k: 'f2', l: 'Le bien', t: 'title' },
              { k: 'origin', l: 'Origine de propriété', t: 'area', rows: 2, hint: 'Date, notaire, vente ou succession' }, { k: 'easements', l: 'Servitudes', w: 6 }, { k: 'mortgages', l: 'Hypothèques', w: 6 }, { k: 'furniture', l: 'Mobilier inclus', w: 6 }, { k: 'possession', l: 'Entrée dans les lieux', w: 6, hint: 'Vide : le jour de l’acte' },
              ...NOTARY('sellerNotary', 'Notaire du vendeur'), ...NOTARY('buyerNotary', 'Notaire de l’acquéreur'),
              { k: 'f3', l: 'Signature', t: 'title' }, { k: 'special', l: 'Conditions particulières', t: 'area' }, { k: 'place', l: 'Fait à', w: 4 },
            ]} />
            <div className="row">
              <B onClick={async () => { await a.flush(); await deed.flush(); await pdf(`/deals/${d.id}/doc/compromis.pdf`) }}><Icon d={I.doc} /> Ouvrir le compromis</B>
              <B onClick={async () => { await a.flush(); await deed.flush(); compose({ to: [...d.sellers, ...d.buyers], dealId: d.id, kind: 'DOCUMENT', attach: 'compromis', subject: 'Projet de compromis à relire', body: 'Bonjour {client},\n\nVoici le projet de compromis pour {bien}. Relisez-le et dites-moi si une information doit changer.\n\nBien à vous,\n{conseiller}' }) }}>Envoyer pour relecture</B>
              <B kind="main" onClick={async () => { await a.flush(); await deed.flush(); setSign(true) }}>Le compromis est signé</B>
            </div>
          </>
        )}
      </Card>
      {!d.deed?.signedAt ? <div><B sm kind="ghost" onClick={() => setCancel('')}>Annuler ce compromis</B></div> : null}
      {sign ? <Signed title="Compromis signé" action="Enregistrer la signature" d={d} close={() => setSign(false)} submit={async (date, fileId) => { await act('/compromise/sign', { date, fileId }, 'Compromis signé.'); setSign(false) }} /> : null}
      <Modal open={notify !== null} onClose={() => setNotify(null)} title="Notification à l’acquéreur" actions={<B kind="main" onClick={async () => { await act('/compromise/notify', { date: notify }, 'Délai de rétractation calculé.'); setNotify(null) }}>Calculer le délai</B>}><Text label="Première présentation du recommandé" type="date" value={notify} onChange={setNotify} /></Modal>
      <Modal open={cancel !== null} onClose={() => setCancel(null)} title="Annuler le compromis" actions={<B kind="danger" disabled={(cancel ?? '').trim().length < 2} onClick={async () => { await act('/compromise/cancel', { reason: cancel }, 'Compromis annulé. Le bien est de nouveau disponible.'); setCancel(null); go('resume') }}>Annuler le compromis</B>}><p>Le bien redevient disponible. L’ancien compromis reste dans l’historique.</p><Text label="Raison" value={cancel} onChange={setCancel} /></Modal>
    </>
  )
}

function Conditions({ d, go }: PageProps) {
  const a = useSection<Json>(d, 'compromise', d.data.compromise ?? {})
  const rows = (a.value.conditions ?? []) as Json[]
  const set = (v: Json[]) => a.change({ ...a.value, conditions: v })
  const upd = (i: number, o: Json) => set(rows.map((r, j) => (j === i ? { ...r, ...o } : r)))
  const add = (label: string) => set([...rows, { id: uid(), label, dueAt: '' }])
  return (
    <Card title="Conditions suspensives" action={a.status}>
      {rows.map((c, i) => (
        <div key={c.id} className="form">
          <Text label="Condition" w={5} value={c.label} onChange={(v) => upd(i, { label: v })} />
          <Text label="Au plus tard le" type="date" w={3} half value={c.dueAt} onChange={(v) => upd(i, { dueAt: v })} />
          <Text label="Levée le" type="date" w={2} half value={c.liftedAt} onChange={(v) => upd(i, { liftedAt: v || null })} />
          <div className="row act" style={{ '--w': 2 } as React.CSSProperties}>{!c.liftedAt ? <B sm onClick={() => upd(i, { liftedAt: isoDay() })}>Levée aujourd’hui</B> : <Pill tone="green">Levée</Pill>}<B sm icon kind="ghost" label={`Retirer ${c.label}`} onClick={() => set(rows.filter((_, j) => j !== i))}><Icon d={I.trash} size={16} /></B></div>
        </div>
      ))}
      {!rows.length ? <p className="muted">Aucune condition.</p> : null}
      {!d.compromise?.signedAt ? <div className="chips">{['Obtention du prêt de l’acquéreur', 'Droit de préemption', 'Vente d’un autre bien', 'Obtention d’un permis de construire', 'Autre condition'].map((l) => <button key={l} type="button" className="chip" onClick={() => add(l)}>+ {l}</button>)}</div> : null}
      {rows.length && rows.every((c) => c.liftedAt) && d.compromise?.signedAt ? <div><B kind="main" onClick={async () => { await a.flush(); go('acte') }}>Passer à l’acte</B></div> : null}
    </Card>
  )
}

function Sequestre({ d }: PageProps) {
  const a = useSection<Json>(d, 'compromise', d.data.compromise ?? {})
  const price = a.value.priceCents as number | undefined
  const pct = a.value.escrow?.amountCents && price ? Math.round((a.value.escrow.amountCents / price) * 1000) / 10 : null
  return (
    <Card title="Séquestre" action={a.status}>
      <p className="muted">La somme que l’acquéreur bloque après la signature, imputée sur le prix.</p>
      <Form value={a.value} onChange={a.change} fields={[{ k: 'escrow.amountCents', l: 'Montant', t: 'money', w: 4, hint: pct ? `${String(pct).replace('.', ',')} % du prix` : undefined }, { k: 'escrow.holder', l: 'Versé à', w: 4, hint: 'Notaire ou agence' }, { k: 'escrow.dueAt', l: 'Au plus tard le', t: 'date', w: 4 }, { k: 'escrow.receivedAt', l: 'Reçu le', t: 'date', w: 4 }]} />
      {price ? <div className="chips">{[5, 10].map((p) => <button key={p} type="button" className="chip" onClick={() => a.change({ ...a.value, escrow: { ...a.value.escrow, amountCents: Math.round((price * p) / 100) } })}>{p} % : {eur(Math.round((price * p) / 100))}</button>)}</div> : null}
      {a.value.escrow?.holder && /agence/i.test(a.value.escrow.holder) ? <Note tone="warn" title="L’agence peut-elle recevoir ces fonds ?">Seulement si votre garantie financière et votre carte le prévoient.</Note> : null}
    </Card>
  )
}

function Acte({ d, go }: PageProps) {
  const { me } = useAgency()
  const act = useAct(d)
  const pdf = usePdf()
  const a = useSection<Json>(d, 'deed', d.data.deed ?? {})
  const [sign, setSign] = useState<string | null>(null)
  const f = d.data.compromise?.feesCents ?? d.data.mandate?.feesCents ?? 0
  const ht = Math.round(f / 1.2)
  const split = (d.data.split ?? []) as Json[]
  return (
    <>
      <Card title="Acte authentique" action={d.deed?.signedAt ? <Pill tone="green">Signé le {day(d.deed.signedAt)}</Pill> : a.status}>
        {!d.deed?.signedAt ? (
          <>
            <div className="form"><Text label="Date prévue" type="date" w={4} value={a.value.expectedAt} onChange={(v) => a.change({ ...a.value, expectedAt: v })} /><Text label="Heure et lieu" w={8} value={a.value.place} onChange={(v) => a.change({ ...a.value, place: v })} /></div>
            {!d.compromise?.signedAt ? <Note tone="warn" title="Le compromis n’est pas encore signé"><B sm onClick={() => go('compromis')}>Aller au compromis</B></Note> : <div className="row"><B onClick={() => pdf(`/deals/${d.id}/doc/fiche-liaison.pdf`)}>Fiche de liaison notaire</B><B kind="main" onClick={async () => { await a.flush(); setSign(isoDay()) }}>L’acte est signé</B></div>}
          </>
        ) : <Note tone="ok" title="Bien vendu">Bravo. Pensez à demander une recommandation à vos clients.</Note>}
      </Card>
      <Card title="Honoraires">
        <table className="t"><tbody><tr><th scope="row" style={{ background: 'none' }}>TTC</th><td className="num">{eurc(f)}</td></tr><tr><th scope="row" style={{ background: 'none' }}>Hors taxes</th><td className="num">{eurc(ht)}</td></tr>{split.map((l, i) => <tr key={i}><th scope="row" style={{ background: 'none' }}>{memberName(me, l.memberId)}, {l.side === 'ENTRY' ? 'mandat' : 'acquéreur'}</th><td className="num">{String(l.percent).replace('.', ',')} %, {eur(Math.round((ht * l.percent) / 100))} HT</td></tr>)}</tbody></table>
        <div className="form"><Text label="Honoraires encaissés le" type="date" w={4} value={a.value.feesPaidAt} onChange={(v) => a.change({ ...a.value, feesPaidAt: v })} /></div>
        <div className="row"><B onClick={() => pdf(`/deals/${d.id}/doc/honoraires.pdf`)}><Icon d={I.doc} /> Note d’honoraires</B><B onClick={() => go('repartition')}>Modifier la répartition</B></div>
      </Card>
      <Modal open={sign !== null} onClose={() => setSign(null)} title="Acte signé" actions={<B kind="main" onClick={async () => { await act('/deed/sign', { date: sign }, 'Bien vendu.'); setSign(null) }}>Enregistrer</B>}><Text label="Signé le" type="date" value={sign} onChange={setSign} /></Modal>
    </>
  )
}

const PAGES: Record<string, (p: PageProps) => ReactNode> = { resume: Resume, documents: Documents, messages: Sent, repartition: Repartition, vendeur: Vendeur, 'profil-vendeur': Profil, bien: Bien, photos: Photos, estimation: Estimation, mandat: Mandat, acquereurs: Acquereurs, diagnostics: Diagnostics, prestations: Prestations, annonce: Annonce, affiche: Affiche, 'compte-rendu': CompteRendu, visites: Visites, offres: Offres, acquereur: Acquereur, compromis: CompromisPage, conditions: Conditions, sequestre: Sequestre, acte: Acte }
