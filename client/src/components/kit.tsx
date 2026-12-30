import { createPortal } from 'react-dom'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { BAI } from '../constants/bailio-tokens'
import { ApiError } from '../lib/api'

/** Fenêtres, messages et confirmations, communs à tout le site. */

export function Modal({ open, onClose, title, children, actions, width = 560 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; actions?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  // onClose change à chaque affichage chez la plupart des appelants (fonction écrite sur place) : gardé dans une
  // référence, il ne relance pas l'effet. Sinon chaque lettre tapée remettait le curseur sur le premier bouton
  // (« Fermer »), et la touche suivante fermait la fenêtre.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && [...document.querySelectorAll('[aria-modal=true]')].at(-1) === ref.current && setTimeout(() => closeRef.current(), 0)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    setTimeout(() => (ref.current?.querySelector<HTMLElement>('input:not([hidden]), select, textarea') ?? ref.current?.querySelector<HTMLElement>('button'))?.focus(), 0)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      prev?.focus?.()
    }
  }, [open])
  if (!open) return null
  // À la racine du document : une fenêtre ouverte depuis un formulaire n'est pas dans ce formulaire (sinon l'envoi recharge la page).
  return createPortal(
    <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ position: 'fixed', inset: 0, background: BAI.overlay, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className="panel-in" style={{ background: BAI.surface, borderRadius: 16, width: '100%', maxWidth: width, maxHeight: 'calc(100dvh - 32px)', overflow: 'hidden', padding: 'clamp(20px, 4vw, 28px)', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <h2 style={{ fontSize: 24 }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ border: 'none', background: 'none', padding: 6, cursor: 'pointer', color: BAI.inkSoft }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        {/* Seul le contenu défile s'il est trop long : le titre et les boutons restent toujours visibles. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, overflowY: 'auto', minHeight: 0, flex: '0 1 auto', margin: '-4px', padding: '4px' }}>{children}</div>
        {actions ? (
          <div className="col-md" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', flexShrink: 0 }}>
            {actions}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}

interface ToastState {
  show: (message: string, tone?: 'ok' | 'error') => void
  error: (err: unknown) => void
}
const ToastContext = createContext<ToastState | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'error'; id: number } | null>(null)
  const show = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => setMsg({ text, tone, id: Date.now() }), [])
  // Action abandonnée par le propriétaire (fenêtre fermée) : pas de message d'erreur.
  const error = useCallback((err: unknown) => (err as Error | null)?.name === 'Cancelled' ? undefined : show(errorMessage(err), 'error'), [show])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), msg.tone === 'error' ? 10000 : 3500)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <ToastContext.Provider value={{ show, error }}>
      {children}
      {/* Erreur : en haut de l'écran, bien visible, avec son intitulé ; elle reste jusqu'à ce qu'on la ferme (ou 10 s). */}
      <div aria-live="assertive" className="toast-wrap toast-wrap--error" style={{ position: 'fixed', left: 16, right: 16, display: 'flex', justifyContent: 'center', zIndex: 70, pointerEvents: 'none' }}>
        {msg?.tone === 'error' ? (
          <div key={msg.id} role="alert" className="panel-in" style={{ background: BAI.error, color: BAI.surface, padding: '14px 14px 14px 18px', borderRadius: 16, fontSize: 15, maxWidth: 560, width: '100%', lineHeight: 1.45, pointerEvents: 'auto', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0, marginTop: 1 }}>
              <path d="M12 3 2 20h20z" />
              <path d="M12 10v4M12 17h.01" />
            </svg>
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <strong style={{ fontSize: 16 }}>Erreur</strong>
              <span>{msg.text}</span>
            </span>
            <button type="button" onClick={() => setMsg(null)} aria-label="Fermer le message d’erreur" style={{ background: 'none', border: 'none', color: BAI.surface, fontSize: 22, lineHeight: 1, cursor: 'pointer', padding: '0 4px', fontFamily: 'inherit' }}>
              ×
            </button>
          </div>
        ) : null}
      </div>
      <div aria-live="polite" className="toast-wrap" style={{ position: 'fixed', left: 16, right: 16, display: 'flex', justifyContent: 'center', zIndex: 60, pointerEvents: 'none' }}>
        {msg && msg.tone !== 'error' ? (
          <div key={msg.id} role="status" style={{ background: BAI.night, color: BAI.surface, padding: '14px 20px', borderRadius: 14, fontSize: 15, fontWeight: 500, maxWidth: 520, lineHeight: 1.45, pointerEvents: 'auto' }}>
            {msg.text}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  )
}

// ── Confirmation avant un envoi ──────────────────────────────────────────────

interface ConfirmOptions {
  title: string
  text?: ReactNode
  confirm?: string
}
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>
const ConfirmContext = createContext<ConfirmFn | null>(null)

/**
 * Fenêtre « Envoyer cet email ? » : un email parti ne se reprend pas, on le confirme d'un second clic.
 * `const confirm = useConfirm()` puis `if (!(await confirm({ title, text }))) return`.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null)
  const confirm = useCallback<ConfirmFn>((o) => new Promise<boolean>((resolve) => setAsk({ ...o, resolve })), [])
  const close = (v: boolean) => {
    ask?.resolve(v)
    setAsk(null)
  }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(ask)}
        onClose={() => close(false)}
        title={ask?.title ?? ''}
        width={460}
        actions={
          <>
            <button type="button" className="b" onClick={() => close(false)}>
              Annuler
            </button>
            <button type="button" className="b b--main" onClick={() => close(true)}>
              {ask?.confirm ?? 'Oui, envoyer'}
            </button>
          </>
        }
      >
        {ask?.text ? <span style={{ fontSize: 15, color: BAI.inkMid, lineHeight: 1.5 }}>{ask.text}</span> : null}
      </Modal>
    </ConfirmContext.Provider>
  )
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext)
  // Hors du fournisseur (tests de composants) : on envoie sans demander.
  return ctx ?? (async () => true)
}

export function useToast(): ToastState {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast hors ToastProvider')
  return ctx
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error && err.message) return err.message
  return 'Une erreur est survenue.'
}

export function Spinner({ size = 28 }: { size?: number }) {
  return <span aria-hidden style={{ width: size, height: size, borderRadius: '50%', border: `3px solid ${BAI.border}`, borderTopColor: BAI.owner, animation: 'bailio-spin .8s linear infinite', display: 'inline-block' }} />
}
export function Loader() {
  return (
    <div style={{ padding: '80px 0', display: 'flex', justifyContent: 'center' }} role="status">
      <span className="sr-only">Chargement</span>
      <Spinner />
    </div>
  )
}

export function LoadError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="page">
      <div className="note note--warn" role="alert">
        <h1 style={{ fontSize: 22 }}>Impossible d’afficher cette page</h1>
        <span>{message}</span>
        {retry ? (
          <button type="button" className="b" style={{ alignSelf: 'flex-start', marginTop: 8 }} onClick={retry}>
            Réessayer
          </button>
        ) : null}
      </div>
    </div>
  )
}
