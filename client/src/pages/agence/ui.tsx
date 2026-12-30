import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAddressSuggestions, type AddressSuggestion } from '../../components/AddressField'
import { errorMessage, useToast } from '../../components/kit'
import { api, openPdfFrom, pdfUrl } from '../../lib/api'
import { loadCache } from '../../lib/loadCache'
import type { Json } from './types'

/** Composants de l'espace agence : denses, une seule forme de champ, un seul bouton cuivre par écran. */

// ── Formats ──────────────────────────────────────────────────────────────────

const space = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
export const eur = (c: number | null | undefined) => (c === null || c === undefined ? '' : `${space(String(Math.round(c / 100)))} €`)
export const eurc = (c: number | null | undefined) => (c === null || c === undefined ? '' : `${space(Math.trunc(Math.abs(c) / 100).toString())}${c % 100 ? `,${String(Math.abs(c) % 100).padStart(2, '0')}` : ''} €`)
export const day = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '')
export const hour = (d: string) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')
export const longDay = (d: string) => {
  const s = new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  return s[0].toUpperCase() + s.slice(1)
}
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
export const num = (v: unknown) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v))

// ── Boutons ──────────────────────────────────────────────────────────────────

export function B({ children, kind, sm, icon, to, href, onClick, disabled, title, type = 'button', label }: { children?: ReactNode; kind?: 'main' | 'soft' | 'ghost' | 'danger' | 'dark'; sm?: boolean; icon?: boolean; to?: string; href?: string; onClick?: () => unknown; disabled?: boolean; title?: string; type?: 'button' | 'submit'; label?: string }) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])
  const cls = `b${kind ? ` b--${kind}` : ''}${sm ? ' b--sm' : ''}${icon ? ' b--icon' : ''}`
  if (to) return <Link className={cls} to={to} aria-label={label} title={title}>{children}</Link>
  if (href) return <a className={cls} href={href} aria-label={label} title={title} {...(/^https?:/.test(href) ? { target: '_blank', rel: 'noopener' } : {})}>{children}</a>
  const run = async () => {
    const r = onClick?.()
    if (!(r instanceof Promise)) return
    setBusy(true)
    try {
      await r
    } catch (e) {
      toast.error(e)
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  return (
    <button type={type} className={cls} onClick={() => void run()} disabled={disabled || busy} aria-busy={busy || undefined} aria-label={label} title={title}>
      {children}
    </button>
  )
}

/** Ouvre un PDF de l'agence dans un nouvel onglet. */
export function usePdf() {
  const toast = useToast()
  return useCallback((path: string, body?: unknown) => openPdfFrom(() => pdfUrl(`/agence${path}`, { timeout: 60_000, ...(body ? { method: 'POST' as const, body } : {}) })).catch(toast.error), [toast])
}

export const Icon = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
    <path d={d} />
  </svg>
)
export const I = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6',
  sale: 'M4 7h16v13H4zM9 7V4h6v3M4 12h16',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c.4-4 3-6 6.5-6s6.1 2 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3.2 2.7 3.5 5.5',
  plus: 'M12 5v14M5 12h14',
  star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  phone: 'M5 4h4l1.5 5-2.5 1.5a11 11 0 0 0 5.5 5.5L15 13.5l5 1.5v4a1.5 1.5 0 0 1-1.6 1.5C10.5 20 4 13.5 3.5 5.6A1.5 1.5 0 0 1 5 4',
  sms: 'M4 5h16v11H10l-5 4v-4H4z',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 21h4',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  shield: 'M12 3 4.5 6v6c0 4.5 3.2 7.5 7.5 9 4.3-1.5 7.5-4.5 7.5-9V6zM9 12l2.2 2.2L15.5 10',
  photo: 'M4 7h4l1.5-2.5h5L16 7h4v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7',
  euro: 'M17.5 6.5A7 7 0 1 0 17.5 17.5M4 10.5h9M4 13.5h9',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  spark: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
}

// ── Petits blocs ─────────────────────────────────────────────────────────────

export const Pill = ({ tone, children }: { tone?: 'green' | 'copper' | 'fir' | 'dark' | 'error'; children: ReactNode }) => <span className={`pill${tone ? ` pill--${tone}` : ''}`}>{children}</span>
export const Note = ({ tone, title, children }: { tone?: 'warn' | 'ok'; title?: ReactNode; children?: ReactNode }) => (
  <div className={`note${tone ? ` note--${tone}` : ''}`}>
    {title ? <strong>{title}</strong> : null}
    {children ? <div>{children}</div> : null}
  </div>
)
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <h3>{title}</h3>
    {children}
  </div>
)
export function Head({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="head">
      <h1>{title}</h1>
      {children ? <div className="head__end">{children}</div> : null}
    </div>
  )
}
export function Card({ title, action, children, flush, id }: { title?: ReactNode; action?: ReactNode; children?: ReactNode; flush?: boolean; id?: string }) {
  return (
    <section className={`card${flush ? ' card--flush' : ''}`} id={id}>
      {title ? (
        <div className="card__head">
          <h2>{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: Array<[T, string]>; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map(([v, l]) => (
        <button key={v} type="button" role="tab" aria-selected={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}

/** Image protégée de l'agence, demandée avec la session. */
const imgs = new Map<string, Promise<string>>()
export function Photo({ id, alt = '', style, children }: { id: string | null | undefined; alt?: string; style?: CSSProperties; children?: ReactNode }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    setSrc(null)
    if (!id) return
    let ok = true
    if (!imgs.has(id)) imgs.set(id, pdfUrl(`/agence/files/${id}`))
    imgs.get(id)!.then((u) => ok && setSrc(u)).catch(() => imgs.delete(id))
    return () => void (ok = false)
  }, [id])
  return (
    <div className="ph" style={style}>
      {src ? <img src={src} alt={alt} /> : <Icon d={I.home} size={26} />}
      {children}
    </div>
  )
}

// ── Champs ───────────────────────────────────────────────────────────────────

interface Shell {
  label: ReactNode
  hint?: ReactNode
  w?: number
  half?: boolean
}
const wide = (w?: number) => (w ? ({ '--w': w } as CSSProperties) : undefined)

export function Text({ label, hint, w, half, value, onChange, type = 'text', placeholder, max = 300, rows, auto, required, list }: Shell & { value: string | null | undefined; onChange: (v: string) => void; type?: string; placeholder?: string; max?: number; rows?: number; auto?: string; required?: boolean; list?: string }) {
  const id = useId()
  const p = { id, className: 'in', value: value ?? '', placeholder, maxLength: type === 'date' ? undefined : max, required, 'aria-describedby': hint ? `${id}h` : undefined }
  return (
    <div className={`field${half ? ' half' : ''}`} style={wide(w)}>
      <label htmlFor={id}>{label}</label>
      {rows ? <textarea {...p} rows={rows} onChange={(e) => onChange(e.target.value)} /> : <input {...p} type={type} autoComplete={auto ?? 'off'} list={list} onChange={(e) => onChange(e.target.value)} />}
      {hint ? <span className="hint" id={`${id}h`}>{hint}</span> : null}
    </div>
  )
}

/** Nombre ou montant. `money` : la valeur est en centimes, la saisie en euros. */
export function Num({ label, hint, w, half, value, onChange, suffix, money }: Shell & { value: number | null | undefined; onChange: (v: number | null) => void; suffix?: string; money?: boolean }) {
  const id = useId()
  const show = (v: number | null | undefined) => (v === null || v === undefined ? '' : money ? (v % 100 ? (v / 100).toFixed(2).replace('.', ',') : space(String(v / 100))) : String(v).replace('.', ','))
  const [text, setText] = useState(show(value))
  const focus = useRef(false)
  useEffect(() => {
    if (!focus.current) setText(show(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const read = (t: string) => {
    const n = Number(t.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.'))
    return t.trim() === '' || !Number.isFinite(n) || n < 0 ? null : money ? Math.round(n * 100) : n
  }
  return (
    <div className={`field${half ? ' half' : ''}`} style={wide(w)}>
      <label htmlFor={id}>{label}</label>
      <div className="suffix">
        <input
          id={id}
          className="in num"
          inputMode="decimal"
          autoComplete="off"
          maxLength={16}
          value={text}
          aria-describedby={hint ? `${id}h` : undefined}
          onFocus={() => (focus.current = true)}
          onBlur={() => {
            focus.current = false
            setText(show(read(text)))
          }}
          onChange={(e) => {
            setText(e.target.value)
            onChange(read(e.target.value))
          }}
        />
        {money || suffix ? <span>{money ? '€' : suffix}</span> : null}
      </div>
      {hint ? <span className="hint" id={`${id}h`}>{hint}</span> : null}
    </div>
  )
}

export function Pick({ label, hint, w, half, value, onChange, options, empty = 'Choisir' }: Shell & { value: string | null | undefined; onChange: (v: string) => void; options: Array<[string, string]> | string[]; empty?: string | null }) {
  const id = useId()
  const opts = options.map((o) => (typeof o === 'string' ? ([o, o] as const) : o))
  return (
    <div className={`field${half ? ' half' : ''}`} style={wide(w)}>
      <label htmlFor={id}>{label}</label>
      <select id={id} className="in" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {empty !== null ? <option value="">{empty}</option> : null}
        {value && !opts.some(([v]) => v === value) ? <option value={value}>{value}</option> : null}
        {opts.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  )
}

export function Choice({ label, hint, w, value, onChange, options, multi }: Shell & { value: string | string[] | null | undefined; onChange: (v: any) => void; options: Array<[string, string]>; multi?: boolean }) {
  const on = (v: string) => (multi ? ((value ?? []) as string[]).includes(v) : value === v)
  return (
    <fieldset className="field" style={wide(w)}>
      <legend>{label}</legend>
      <div className="chips" style={{ marginTop: 5 }}>
        {options.map(([v, l]) => (
          <button key={v} type="button" className="chip" aria-pressed={on(v)} onClick={() => onChange(multi ? (on(v) ? ((value ?? []) as string[]).filter((x) => x !== v) : [...((value ?? []) as string[]), v]) : on(v) ? null : v)}>
            {l}
          </button>
        ))}
      </div>
      {hint ? <span className="hint">{hint}</span> : null}
    </fieldset>
  )
}

export function Tick({ label, checked, onChange, w = 12 }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; w?: number }) {
  return (
    <label className="check" style={wide(w)}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

export function Address({ label, w, value, onChange, hint }: Shell & { value: Json | undefined; onChange: (v: Json) => void }) {
  const text = String(value?.label ?? '')
  const pick = (s: AddressSuggestion) => onChange({ ...value, ...s })
  const a = useAddressSuggestions(text, pick)
  return (
    <div className="field" style={{ ...wide(w), position: 'relative' }}>
      <label htmlFor={a.id}>{label}</label>
      <input
        className="in"
        {...a.inputProps}
        value={text}
        placeholder="Commencez à écrire, puis choisissez"
        onChange={(e) => {
          a.reopen()
          // Adresse retapée : la commune et la position de l'ancienne ne valent plus.
          onChange({ ...value, label: e.target.value, inseeCode: '', banId: '', lat: null, lon: null })
        }}
      />
      {a.list}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  )
}

// ── Formulaire décrit par une liste ──────────────────────────────────────────

export interface F {
  k: string
  l: string
  t?: 'text' | 'area' | 'num' | 'money' | 'pick' | 'yesno' | 'date' | 'choice' | 'multi' | 'address' | 'tick' | 'title' | 'email' | 'tel'
  o?: Array<[string, string]> | string[]
  w?: number
  hint?: string
  s?: string
  max?: number
  rows?: number
  if?: (v: Json) => boolean
}
const get = (o: Json, k: string) => k.split('.').reduce<any>((x, p) => x?.[p], o)
export function setIn(o: Json, k: string, v: unknown): Json {
  const [h, ...r] = k.split('.')
  return { ...o, [h]: r.length ? setIn(o?.[h] ?? {}, r.join('.'), v) : v }
}
const YESNO: Array<[string, string]> = [['Oui', 'Oui'], ['Non', 'Non']]

export function Form({ fields, value, onChange }: { fields: F[]; value: Json; onChange: (v: Json) => void }) {
  return (
    <div className="form">
      {fields.filter((f) => !f.if || f.if(value)).map((f) => {
        const v = get(value, f.k)
        const set = (x: unknown) => onChange(setIn(value, f.k, x))
        const p = { label: f.l, hint: f.hint, w: f.w }
        const pairs = (f.o ?? []).map((x) => (typeof x === 'string' ? ([x, x] as [string, string]) : x))
        switch (f.t) {
          case 'title': return <h3 className="sub" key={f.k}>{f.l}</h3>
          case 'area': return <Text key={f.k} {...p} w={f.w ?? 12} value={v} onChange={set} rows={f.rows ?? 3} max={f.max ?? 3000} />
          case 'num': return <Num key={f.k} {...p} w={f.w ?? 3} value={v} onChange={set} suffix={f.s} half />
          case 'money': return <Num key={f.k} {...p} w={f.w ?? 3} value={v} onChange={set} money half />
          case 'pick': return <Pick key={f.k} {...p} value={v} onChange={set} options={pairs} />
          case 'yesno': return <Choice key={f.k} {...p} value={v} onChange={set} options={f.o ? pairs : YESNO} />
          case 'choice': return <Choice key={f.k} {...p} w={f.w ?? 12} value={v} onChange={set} options={pairs} />
          case 'multi': return <Choice key={f.k} {...p} w={f.w ?? 12} value={v} onChange={set} options={pairs} multi />
          case 'address': return <Address key={f.k} {...p} w={f.w ?? 12} value={v} onChange={set} />
          case 'tick': return <Tick key={f.k} label={f.l} w={f.w} checked={Boolean(v)} onChange={set} />
          case 'date': return <Text key={f.k} {...p} type="date" value={v} onChange={set} />
          default: return <Text key={f.k} {...p} value={v} onChange={set} type={f.t === 'email' || f.t === 'tel' ? f.t : 'text'} max={f.max} />
        }
      })}
    </div>
  )
}

/**
 * Saisie enregistrée toute seule, une seconde après la dernière frappe et en quittant la page. `flush` attend que tout
 * soit parti (avant un PDF ou une signature). Les données relues ne remplacent jamais une saisie en cours.
 */
export function useAuto<T>(initial: T, save: (v: T) => Promise<unknown>, after?: () => void) {
  const [value, setValue] = useState(initial)
  const [state, setState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle')
  const toast = useToast()
  const ref = useRef({ value: initial, dirty: false, timer: 0, chain: Promise.resolve() as Promise<unknown>, save, after, alive: true })
  ref.current.save = save
  ref.current.after = after
  const key = JSON.stringify(initial)
  useEffect(() => {
    if (ref.current.dirty) return
    ref.current.value = initial
    setValue(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const flush = useCallback(async () => {
    const r = ref.current
    window.clearTimeout(r.timer)
    if (r.dirty) {
      r.dirty = false
      const v = r.value
      if (r.alive) setState('saving')
      // Les enregistrements partent l'un après l'autre : le plus récent a toujours le dernier mot.
      r.chain = r.chain.catch(() => undefined).then(() => r.save(v))
      try {
        await r.chain
        if (r.alive && !r.dirty) setState('saved')
        r.after?.()
      } catch (e) {
        r.dirty = true
        if (r.alive) setState('error')
        throw e
      }
    } else await r.chain
  }, [])
  const change = useCallback((v: T) => {
    const r = ref.current
    r.value = v
    r.dirty = true
    setValue(v)
    setState('dirty')
    window.clearTimeout(r.timer)
    r.timer = window.setTimeout(() => void flush().catch(toast.error), 900)
  }, [flush, toast])
  useEffect(() => {
    const r = ref.current
    r.alive = true
    const leave = (e: BeforeUnloadEvent) => {
      if (!r.dirty) return
      void flush().catch(() => undefined)
      e.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    return () => {
      window.removeEventListener('beforeunload', leave)
      r.alive = false
      void flush().catch(toast.error)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flush])
  const label = { idle: '', dirty: 'Modification en cours', saving: 'Enregistrement', saved: 'Enregistré', error: 'Pas enregistré : vérifiez votre connexion' }[state]
  return { value, change, flush, status: <span className="saved" role="status">{label}</span> }
}

/** Dépôt de fichiers (bouton et glisser-déposer). */
export function Upload({ category, dealId, clientId, onDone, label = 'Ajouter un fichier', main, photos }: { category: string; dealId?: string; clientId?: string; onDone: (files: Array<{ id: string; name: string }>) => void; label?: string; main?: boolean; photos?: boolean }) {
  const toast = useToast()
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  async function send(list: FileList | null) {
    if (!list?.length) return
    setBusy(true)
    try {
      const all = [...list]
      const out: Array<{ id: string; name: string }> = []
      // Par lots de 5 : une galerie entière passe sans dépasser la taille d'un envoi.
      for (let i = 0; i < all.length; i += 5) {
        const form = new FormData()
        form.set('category', category)
        if (dealId) form.set('dealId', dealId)
        if (clientId) form.set('clientId', clientId)
        for (const f of all.slice(i, i + 5)) form.append('files', f)
        out.push(...(await api<Array<{ id: string; name: string }>>('/agence/files', { method: 'POST', form, timeout: 120_000 })))
      }
      toast.show(out.length > 1 ? `${out.length} fichiers ajoutés.` : 'Fichier ajouté.')
      onDone(out)
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ''
    }
  }
  return (
    <span onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void send(e.dataTransfer.files) }}>
      <input ref={ref} type="file" multiple hidden accept={photos ? 'image/*' : 'image/*,application/pdf'} aria-label={label} onChange={(e) => void send(e.target.files)} />
      <button type="button" className={`b${main ? ' b--main' : ''}`} disabled={busy} onClick={() => ref.current?.click()}>
        <Icon d={photos ? I.photo : I.plus} /> {busy ? 'Envoi en cours' : label}
      </button>
    </span>
  )
}

/** Données de l'API : ce qu'on a déjà vu s'affiche tout de suite, puis se met à jour. */
export function useApi<T>(path: string | null, version = 0) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>(() => ({ path, data: path ? ((loadCache.get(path) as T | undefined) ?? null) : null, error: null }))
  const seq = useRef(0)
  const reload = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try {
      const data = await api<T>(path)
      loadCache.set(path, data)
      if (n === seq.current) setState({ path, data, error: null })
    } catch (e) {
      if (n === seq.current) setState((s) => ({ path, data: s.path === path ? s.data : null, error: errorMessage(e) }))
    }
  }, [path])
  useEffect(() => {
    void reload()
    return () => void seq.current++
  }, [reload, version])
  const mine = state.path === path
  return { data: mine ? state.data : path ? ((loadCache.get(path) as T | undefined) ?? null) : null, error: mine ? state.error : null, reload }
}
