import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader, Modal, useConfirm, useToast } from '../../components/kit'
import { api, API_BASE } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { SESSION_KEY, storage } from '../../lib/storage'
import { AGENCY } from './fields'
import { useQuery } from './lists'
import { Page } from './public'
import { useAgency } from './shell'
import type { Json, Me } from './types'
import { B, Card, Form, Head, Icon, I, Note, Num, Pick, Pill, Tabs, Text, day, eur, uid, useApi, useAuto } from './ui'

/** Réglages : mon profil, l'agence, le barème, l'équipe, les messages types, le compte. */

type Tab = 'moi' | 'agence' | 'bareme' | 'equipe' | 'trames' | 'compte'

export function Reglages() {
  const q = useQuery()
  const { me } = useAgency()
  const boss = me.member!.role === 'DIRECTOR'
  const tab = (q.get('onglet') || 'moi') as Tab
  const tabs: Array<[Tab, string]> = [['moi', 'Mon profil'], ...(boss ? ([['agence', 'Agence'], ['bareme', 'Barème'], ['equipe', 'Équipe'], ['trames', 'Messages types']] as Array<[Tab, string]>) : []), ['compte', 'Données et appareils']]
  return (
    <div className="page">
      <Head title="Réglages" />
      <Tabs label="Réglages" value={tab} onChange={(v) => q.put({ onglet: v })} tabs={tabs} />
      {tab === 'agence' && boss ? <Agence /> : tab === 'bareme' && boss ? <Bareme /> : tab === 'equipe' && boss ? <Equipe /> : tab === 'trames' && boss ? <Trames /> : tab === 'compte' ? <Account /> : <Moi />}
    </div>
  )
}

function Moi() {
  const { me, refresh } = useAgency()
  const toast = useToast()
  const [v, setV] = useState({ name: me.member!.name, phone: me.member!.phone ?? '' })
  return (
    <div className="cols">
      <Card title="Mon profil">
        <div className="form">
          <Text label="Nom" w={6} value={v.name} onChange={(name) => setV({ ...v, name })} />
          <Text label="Téléphone" type="tel" w={6} value={v.phone} onChange={(phone) => setV({ ...v, phone })} />
        </div>
        <p className="small muted">Votre nom et votre téléphone signent les messages et les documents.</p>
        <div><B kind={me.hasEmail ? 'main' : undefined} onClick={async () => { await api('/agence/profile', { method: 'PUT', body: v }); toast.show('Profil enregistré.'); refresh() }}>Enregistrer</B></div>
      </Card>
      <Card title="Mon email">{me.hasEmail ? <p>Votre espace s’ouvre avec <strong>{me.user.email}</strong>, depuis n’importe quel appareil.</p> : <LinkEmail />}</Card>
    </div>
  )
}

export function LinkEmail() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  if (sent) return <Note tone="ok" title="Regardez vos emails">Un lien vient de partir vers {email}. Cliquez dessus dans les 30 minutes. <button type="button" className="b b--ghost b--sm" onClick={() => setSent(false)}>Changer d’adresse</button></Note>
  return (
    <>
      <Note title="Votre espace n’existe que dans ce navigateur">Ajoutez votre email pour le retrouver ailleurs, envoyer des messages, publier et inviter votre équipe.</Note>
      <Text label="Email" type="email" value={email} onChange={setEmail} />
      <div><B kind="main" disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} onClick={async () => { await api('/agence/email', { method: 'POST', body: { email: email.trim() } }); setSent(true) }}>Recevoir le lien de confirmation</B></div>
    </>
  )
}

const saveAgency = (body: Json) => api('/agence/settings', { method: 'PUT', body })

function Agence() {
  const { me, refresh } = useAgency()
  const { templates: _t, scale: _s, reviews: r0, ...data } = me.agency!.data as Json
  const a = useAuto<Json>({ name: me.agency!.name, ...data }, saveAgency, refresh)
  const [reviews, setReviews] = useState<Json[]>(r0 ?? [])
  const toast = useToast()
  return (
    <>
      <Card title="L’agence" action={a.status}>
        <p className="muted">Ces informations sont obligatoires sur le mandat et l’annonce.</p>
        <Form fields={AGENCY} value={a.value} onChange={a.change} />
      </Card>
      <Card title="Avis clients">
        <div id="avis" />
        <p className="muted">Repris dans l’avis de valeur. Seulement de vrais avis, avec l’accord de leur auteur.</p>
        {reviews.map((r, i) => (
          <div key={i} className="form">
            <Text label="Avis" rows={2} w={7} value={r.text} max={400} onChange={(text) => setReviews(reviews.map((x, j) => (j === i ? { ...x, text } : x)))} />
            <Text label="Prénom, ville" w={3} value={r.name} onChange={(name) => setReviews(reviews.map((x, j) => (j === i ? { ...x, name } : x)))} />
            <div className="act" style={{ '--w': 2 } as React.CSSProperties}><B sm kind="ghost" onClick={() => setReviews(reviews.filter((_, j) => j !== i))}>Retirer</B></div>
          </div>
        ))}
        <div className="row"><B onClick={() => setReviews([...reviews, { text: '', name: '' }])}>Ajouter un avis</B><B onClick={async () => { await a.flush(); await saveAgency({ reviews: reviews.filter((r) => r.text?.trim()) }); toast.show('Avis enregistrés.'); refresh() }}>Enregistrer les avis</B></div>
      </Card>
    </>
  )
}

function Bareme() {
  const { me, refresh } = useAgency()
  const toast = useToast()
  const [rows, setRows] = useState<Json[]>(me.agency!.data.scale ?? [])
  const set = (i: number, o: Json) => setRows(rows.map((r, j) => (j === i ? { ...r, ...o } : r)))
  return (
    <Card title="Barème des honoraires">
      <p className="muted">Proposé dans chaque mandat. Il doit être affiché à l’agence et sur votre site.</p>
      {rows.map((r, i) => (
        <div key={i} className="form">
          <Num label="Jusqu’à" money w={4} value={r.upToCents} onChange={(v) => set(i, { upToCents: v })} hint="Vide : au-delà" />
          <Num label="Pourcentage TTC" suffix="%" w={3} half value={r.percent} onChange={(v) => set(i, { percent: v, ...(v ? { fixedCents: null } : {}) })} />
          <Num label="Ou montant fixe TTC" money w={3} half value={r.fixedCents} onChange={(v) => set(i, { fixedCents: v, ...(v ? { percent: null } : {}) })} />
          <div className="act" style={{ '--w': 2 } as React.CSSProperties}><B sm kind="ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Retirer</B></div>
        </div>
      ))}
      {!rows.length ? <p>Aucune tranche.</p> : null}
      <div className="row">
        <B onClick={() => setRows([...rows, {}])}>Ajouter une tranche</B>
        <B kind="main" onClick={async () => {
          await saveAgency({ scale: rows.filter((r) => r.percent || r.fixedCents).sort((x, y) => (x.upToCents ?? Infinity) - (y.upToCents ?? Infinity)) })
          toast.show('Barème enregistré.')
          refresh()
        }}>Enregistrer</B>
      </div>
      {rows.some((r) => r.percent) ? <p className="small muted">Exemple : pour 300 000 €, {(() => { const r = [...rows].sort((x, y) => (x.upToCents ?? Infinity) - (y.upToCents ?? Infinity)).find((x) => !x.upToCents || x.upToCents >= 30_000_000); return r ? eur(r.fixedCents || Math.round(300_000 * (r.percent ?? 0))) : 'aucune tranche ne s’applique' })()}.</p> : null}
    </Card>
  )
}

function Equipe() {
  const { me, refresh } = useAgency()
  const confirm = useConfirm()
  const toast = useToast()
  const [add, setAdd] = useState<Json | null>(null)
  const put = (id: string, body: Json) => api(`/agence/members/${id}`, { method: 'PUT', body }).then(() => (toast.show('Enregistré.'), refresh())).catch(toast.error)
  return (
    <Card title="Équipe" action={me.hasEmail ? <B kind="main" sm onClick={() => setAdd({ rate: 4000 })}>Inviter un conseiller</B> : null}>
      {!me.hasEmail ? <LinkEmail /> : null}
      <ul className="list">
        {me.members.filter((m) => !m.revoked).map((m) => (
          <li key={m.id} style={{ padding: '12px 0' }}>
            <div className="form">
              <div style={{ '--w': 4 } as React.CSSProperties}><strong>{m.name}</strong> {m.accepted ? null : <Pill>Invité</Pill>}<br /><span className="small muted">{m.email}</span></div>
              <RateField value={m.rate} save={(rate) => put(m.id, { rate })} />
              <Pick label="Rôle" w={3} half empty={null} value={m.role} onChange={(role) => void put(m.id, { rate: m.rate ?? 0, role })} options={m.id === me.member!.id ? [['DIRECTOR', 'Responsable']] : [['AGENT', 'Conseiller'], ['DIRECTOR', 'Responsable']]} />
              <div className="act" style={{ '--w': 2 } as React.CSSProperties}>{m.id !== me.member!.id ? <B sm kind="ghost" onClick={async () => { if (await confirm({ title: `Retirer ${m.name} ?`, text: 'Son accès est coupé. Ses dossiers en cours et ses clients vous reviennent.', confirm: 'Retirer' })) { await api(`/agence/members/${m.id}`, { method: 'DELETE' }); refresh() } }}>Retirer</B> : null}</div>
            </div>
          </li>
        ))}
      </ul>
      <Modal open={Boolean(add)} onClose={() => setAdd(null)} title="Inviter un conseiller" actions={<B kind="main" onClick={async () => {
        if (!(await confirm({ title: `Envoyer l’invitation à ${add!.email || 'cette adresse'} ?`, text: 'Cette personne verra tous les dossiers et tous les clients de l’agence.' }))) return
        await api('/agence/members', { method: 'POST', body: { name: add!.name ?? '', email: add!.email ?? '', rate: add!.rate ?? 0 } })
        toast.show('Invitation envoyée.')
        setAdd(null)
        refresh()
      }}>Envoyer l’invitation</B>}>
        <div className="form">
          <Text label="Nom" w={6} value={add?.name} onChange={(name) => setAdd({ ...add, name })} />
          <Text label="Email" type="email" w={6} value={add?.email} onChange={(email) => setAdd({ ...add, email })} />
          <Num label="Sa part des honoraires" suffix="%" w={6} value={(add?.rate ?? 0) / 100} onChange={(v) => setAdd({ ...add, rate: Math.round((v ?? 0) * 100) })} hint="Sert au calcul de son salaire variable" />
        </div>
      </Modal>
    </Card>
  )
}

function RateField({ value, save }: { value: number | null; save: (rate: number) => void }) {
  const [v, setV] = useState<number | null>(value === null ? null : value / 100)
  return <div style={{ '--w': 3 } as React.CSSProperties} onBlur={() => v !== null && Math.round(v * 100) !== value && save(Math.round(Math.min(100, Math.max(0, v)) * 100))}><Num label="Part des honoraires" suffix="%" w={12} value={v} onChange={setV} /></div>
}

function Trames() {
  const { me, refresh } = useAgency()
  const toast = useToast()
  const [rows, setRows] = useState<Json[]>((me as Me).templates)
  const [cur, setCur] = useState<string>(rows[0]?.id ?? '')
  const t = rows.find((x) => x.id === cur)
  const set = (o: Json) => setRows(rows.map((x) => (x.id === cur ? { ...x, ...o } : x)))
  return (
    <Card title="Messages types" action={<B sm onClick={() => { const n = { id: uid(), name: 'Nouveau message', subject: '', body: 'Bonjour {client},\n\n\n\nBien à vous,\n{conseiller}' }; setRows([...rows, n]); setCur(n.id) }}><Icon d={I.plus} size={16} /> Ajouter</B>}>
      <div className="chips">{rows.map((x) => <button key={x.id} type="button" className="chip" aria-pressed={x.id === cur} onClick={() => setCur(x.id)}>{x.name}</button>)}</div>
      {t ? (
        <>
          <div className="form"><Text label="Nom" w={4} value={t.name} onChange={(name) => set({ name })} /><Text label="Objet" w={8} value={t.subject} onChange={(subject) => set({ subject })} /></div>
          <Text label="Message" rows={9} value={t.body} onChange={(body) => set({ body })} max={5000} hint="{client}, {bien}, {conseiller} et {agence} sont remplacés à l’envoi." />
        </>
      ) : null}
      <div className="row">
        <B kind="main" onClick={async () => { await saveAgency({ templates: rows }); toast.show('Messages enregistrés.'); refresh() }}>Enregistrer</B>
        {t ? <B kind="ghost" onClick={() => { const left = rows.filter((x) => x.id !== cur); setRows(left); setCur(left[0]?.id ?? '') }}>Supprimer ce message</B> : null}
      </div>
    </Card>
  )
}

/** Appareils, export, suppression, documents de l'ancien Bailio : aussi servi seul sur /compte. */
export function Account() {
  const { user, signOut } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const { data: devices, reload } = useApi<Array<{ id: string; device: string; ip: string | null; lastSeenAt: string; current: boolean }>>('/account/sessions', 0)
  const { data: docs } = useApi<Array<{ id: string; title: string; createdAt: string }>>('/account/documents', 0)
  const [ask, setAsk] = useState<'EXPORT' | 'DELETE' | null>(null)
  const [code, setCode] = useState('')
  const withMail = Boolean(user?.email)
  const start = async (purpose: 'EXPORT' | 'DELETE') => {
    if (withMail) await api('/account/confirm-code', { method: 'POST', body: { purpose } })
    setCode('')
    setAsk(purpose)
  }
  /** Fichier protégé par la session : lu puis remis au navigateur. */
  const download = async (path: string, name: string, body?: Json) => {
    const r = await fetch(`${API_BASE}/api${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${storage.get(SESSION_KEY)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { message?: string } | null)?.message ?? 'Téléchargement impossible.')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await r.blob())
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
  }
  if (!devices) return <Loader />
  return (
    <>
      {docs?.length ? (
        <Card title={`Mes documents de l’ancien Bailio (${docs.length})`}>
          <p className="muted">Baux, quittances et courriers créés avec l’ancien service. Téléchargez-les.</p>
          <ul className="list">{docs.map((d) => <li key={d.id} className="item"><Icon d={I.doc} /><span className="grow"><strong className="t">{d.title}</strong><span className="s">{day(d.createdAt)}</span></span><B sm onClick={() => download(`/account/documents/${d.id}`, `${d.title}.pdf`)}>Télécharger</B></li>)}</ul>
        </Card>
      ) : null}
      <Card title="Appareils connectés" action={devices.length > 1 ? <B sm onClick={async () => { await api('/account/sessions/revoke-others', { method: 'POST' }); toast.show('Les autres appareils sont déconnectés.'); await reload() }}>Déconnecter les autres</B> : null}>
        <ul className="list">{devices.map((s) => <li key={s.id} className="item"><span className="grow"><strong className="t">{s.device}{s.current ? ' (cet appareil)' : ''}</strong><span className="s">Dernière visite le {day(s.lastSeenAt)}{s.ip ? `, adresse ${s.ip}` : ''}</span></span>{!s.current ? <B sm onClick={async () => { await api(`/account/sessions/${s.id}`, { method: 'DELETE' }); await reload() }}>Déconnecter</B> : null}</li>)}</ul>
      </Card>
      <Card title="Mes données">
        <p className="muted">Téléchargez tout ce que Bailio garde, ou effacez votre compte. L’agence disparaît avec son dernier membre.</p>
        <div className="row"><B onClick={() => start('EXPORT')}>Télécharger mes données</B><B kind="danger" onClick={() => start('DELETE')}>Supprimer mon compte</B></div>
      </Card>
      <Modal open={Boolean(ask)} onClose={() => setAsk(null)} title={ask === 'DELETE' ? 'Supprimer mon compte ?' : 'Télécharger mes données'} actions={
        <B kind={ask === 'DELETE' ? 'danger' : 'main'} disabled={withMail && !/^\d{6}$/.test(code.trim())} onClick={async () => {
          if (ask === 'EXPORT') await download('/account/export', 'bailio-export.json', { code: code.trim() })
          else {
            await api('/account', { method: 'DELETE', body: { code: code.trim() } })
            await signOut()
            nav('/')
          }
          setAsk(null)
        }}>{ask === 'DELETE' ? 'Supprimer définitivement' : 'Télécharger'}</B>
      }>
        {ask === 'DELETE' ? <p>Tout est effacé pour toujours : documents, clients et ventes si vous êtes seul dans l’agence.</p> : null}
        {withMail ? <Text label={`Code à 6 chiffres reçu sur ${user!.email}`} value={code} onChange={setCode} max={6} /> : null}
      </Modal>
    </>
  )
}

export const Compte = () => (
  <Page title="Mon compte" wide>
    <p><Link to="/agence">Aller à l’espace agence</Link></p>
    <Account />
  </Page>
)

