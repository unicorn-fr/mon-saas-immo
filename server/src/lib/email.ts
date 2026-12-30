import nodemailer from 'nodemailer'
import { env } from '../env.js'
import { mailError } from '../domain/mailError.js'

export interface EmailAttachment {
  filename: string
  content: Buffer
}

export interface Email {
  to: string
  subject: string
  text: string
  html: string
  attachments?: EmailAttachment[]
  /** Adresse de réponse (le propriétaire, pour un email envoyé à son locataire). */
  replyTo?: string
  /** Email au nom du propriétaire : gardé dans l'historique (onglet « Emails » de la fiche du locataire). */
  log?: { userId: string; leaseId?: string | null; tenantId?: string | null; kind?: string }
}

/** Adresse provisoire d'un espace ouvert sans connexion : aucun email n'y part jamais. */
export const NO_MAIL_DOMAIN = 'sans-email.invalid'

/**
 * Envoi par le Service Mail Infomaniak de bailio.fr (Suisse), en SMTP authentifié sur le port 587 (mail.infomaniak.com).
 * Le VPS Lite ne peut pas remettre lui-même les emails (port 25 sortant fermé) : il les confie au Service Mail,
 * qui les signe (DKIM géré par Infomaniak, SPF include:spf.infomaniak.ch).
 * Sans SMTP renseigné (développement, tests), les emails sont écrits dans les logs.
 */
const smtp =
  env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        requireTLS: env.SMTP_PORT !== 465,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
        pool: true,
        maxConnections: 2,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      })
    : null

/** Service d'envoi utilisé (affiché sur /health, sans aucun secret). */
export const emailMode = (): 'smtp' | 'none' => (smtp ? 'smtp' : 'none')

const transient = (err: unknown) => {
  const e = err as { code?: string; responseCode?: number }
  return ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ESOCKET', 'EDNS', 'ECONNECTION'].includes(e.code ?? '') || (e.responseCode !== undefined && e.responseCode >= 400 && e.responseCode < 500)
}

/** Envoi par SMTP, avec un nouvel essai après une erreur passagère ; sinon affichage dans les logs. */
export async function sendEmail(email: Email): Promise<void> {
  if (email.to.endsWith(`@${NO_MAIL_DOMAIN}`)) return
  if (!smtp) {
    console.info(`[email] (non envoyé, aucun service d'email configuré) → ${email.to} · ${email.subject}\n${email.text}`)
    await logEmail(email)
    return
  }
  const message = {
    from: env.EMAIL_FROM,
    to: email.to,
    subject: email.subject,
    text: email.text,
    html: email.html,
    replyTo: email.replyTo,
    // Email envoyé par le service, pas par une personne : ni réponse automatique ni accusé de lecture en retour.
    headers: { 'Auto-Submitted': 'auto-generated' },
    attachments: email.attachments?.map((a) => ({ filename: a.filename, content: a.content })),
  }
  try {
    try {
      await smtp.sendMail(message)
    } catch (err) {
      if (!transient(err)) throw err
      await new Promise((r) => setTimeout(r, 2000))
      await smtp.sendMail(message)
    }
  } catch (err) {
    // Le détail reste dans les logs du serveur ; le propriétaire lit ce qui s'est passé et quoi faire.
    const e = err as { code?: string; responseCode?: number; response?: string }
    console.error(`[email] envoi refusé → ${email.to} · ${email.subject} · ${e.code ?? ''} ${e.responseCode ?? ''} ${e.response ?? (err as Error).message}`)
    throw mailError(err, email.to)
  }
  await logEmail(email)
}

/** Trace d'un email parti au nom du propriétaire : objet, destinataire, date (jamais le contenu). */
async function logEmail(email: Email) {
  if (!email.log) return
  const { prisma } = await import('../db.js')
  await prisma.emailLog
    .create({ data: { userId: email.log.userId, leaseId: email.log.leaseId ?? null, tenantId: email.log.tenantId ?? null, to: email.to, subject: email.subject.slice(0, 300), kind: email.log.kind ?? 'OTHER' } })
    .catch((e) => console.error('[email] historique', e))
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * Pied de chaque email : qui écrit et comment répondre. Les messageries classent plus volontiers en indésirables un
 * email réduit à un lien, sans expéditeur identifiable ni adresse de contact.
 */
const FOOTER = ['Bailio, le logiciel de vente des agents immobiliers · https://bailio.fr', 'Une question ? Répondez à cet email ou écrivez à contact@bailio.fr.']

/** Gabarit sobre : un titre, quelques paragraphes, un bouton (et son adresse en clair). */
export function layout(opts: { title: string; paragraphs: string[]; cta?: { label: string; url: string }; brand?: string; footer?: string[] }): { html: string; text: string } {
  // Email au nom d'une agence : son nom en tête et ses coordonnées en pied, à la place de Bailio.
  const footer = opts.footer ?? FOOTER
  const p = opts.paragraphs.map((x) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#3a3a3a">${escape(x).replace(/\n/g, '<br>')}</p>`).join('')
  const cta = opts.cta
    ? `<p style="margin:24px 0"><a href="${escape(opts.cta.url)}" style="display:inline-block;background:#17392f;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 26px;border-radius:10px">${escape(opts.cta.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#5f5f5f">Le bouton ne s’ouvre pas ? Copiez cette adresse dans votre navigateur :<br><span style="word-break:break-all;color:#17392f">${escape(opts.cta.url)}</span></p>`
    : ''
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f4f4;font-family:Helvetica,Arial,sans-serif;color:#111111">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(opts.paragraphs[0] ?? opts.title)}</div>
<div style="max-width:560px;margin:0 auto;padding:40px 24px">
<p style="margin:0 0 32px;font-family:Helvetica,Arial,sans-serif;font-weight:800;letter-spacing:-0.5px;font-size:28px;color:#111111">${escape(opts.brand ?? 'Bailio')}</p>
<h1 style="margin:0 0 20px;font-family:Helvetica,Arial,sans-serif;font-weight:700;letter-spacing:-0.5px;font-size:28px;line-height:1.15">${escape(opts.title)}</h1>
${p}${cta}
<p style="margin:40px 0 0;font-size:13px;line-height:1.5;color:#5f5f5f">${footer.map(escape).join('<br>')}</p>
</div></body></html>`
  const text = [opts.title, '', ...opts.paragraphs, ...(opts.cta ? ['', `${opts.cta.label} : ${opts.cta.url}`] : []), '', '--', ...footer].join('\n')
  return { html, text }
}
