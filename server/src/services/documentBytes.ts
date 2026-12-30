import type { Document as DocRow, User } from '@prisma/client'
import { HttpError } from '../lib/http.js'
import { contractFor, leaseOwned, readProfile } from './contract.js'
import { renderLeasePdf } from './annexes.js'
import { renderGuaranteePdf } from '../pdf/guarantee.js'
import { renderReceiptPdf, type ReceiptInput } from '../pdf/receipt.js'
import { renderLetterPdf, type LetterRender } from '../pdf/letter.js'
import { renderInventoryPdf, type InventoryInput } from '../pdf/inventory.js'
import type { ContractInput, Guarantor } from '../domain/contract.js'
import { filesAsDataUrls } from '../routes/helpers.js'

/** Documents de l'ancien Bailio (bail, quittances, courriers) : toujours téléchargeables par leur propriétaire. */
/** Octets d'un document : fichier déposé, ou PDF régénéré à l'identique depuis sa copie figée. */
export async function documentBytes(user: User, doc: DocRow): Promise<{ bytes: Buffer; mime: string }> {
  if (doc.file) return { bytes: Buffer.from(doc.file), mime: doc.mimeType }
  const snap = doc.snapshot as Record<string, unknown> | null
  if (!snap) throw new HttpError(404, 'Document introuvable.')
  switch (doc.kind) {
    case 'LEASE':
      if ('landlord' in snap && 'terms' in snap) return { bytes: await renderLeasePdf(snap as unknown as ContractInput, doc.propertyId), mime: 'application/pdf' }
      if (doc.leaseId) {
        // Ancien bail du tunnel : rendu depuis ses réponses d'origine.
        const lease = await leaseOwned(user.id, doc.leaseId)
        return { bytes: await renderLeasePdf(await contractFor(user, lease), lease.propertyId), mime: 'application/pdf' }
      }
      break
    case 'GUARANTEE':
      return { bytes: await renderGuaranteePdf(snap.contract as ContractInput, snap.guarantor as Guarantor), mime: 'application/pdf' }
    case 'RECEIPT':
    case 'PARTIAL_RECEIPT':
    case 'RENT_NOTICE': {
      const r = snap as unknown as ReceiptInput
      const sig = r.landlord?.signature || readProfile(user).signature || undefined
      return { bytes: await renderReceiptPdf({ ...r, landlord: { ...r.landlord, signature: sig }, paidOn: r.paidOn ? new Date(r.paidOn) : null, dueDate: r.dueDate ? new Date(r.dueDate) : null }), mime: 'application/pdf' }
    }
    case 'LETTER': {
      const l = snap.letter as LetterRender
      // Courrier enregistré avant que la signature soit ajoutée : elle est reprise du profil.
      const sig = l.landlord?.signature || readProfile(user).signature || undefined
      return { bytes: await renderLetterPdf({ ...l, landlord: { ...l.landlord, signature: sig }, date: new Date(l.date ?? doc.createdAt) }), mime: 'application/pdf' }
    }
    case 'INVENTORY': {
      const inv = snap as unknown as Omit<InventoryInput, 'photos'> & { photoIds: string[] }
      return { bytes: await renderInventoryPdf({ ...inv, photos: await filesAsDataUrls(user.id, inv.photoIds ?? []) }), mime: 'application/pdf' }
    }
  }
  throw new HttpError(404, 'Document introuvable.')
}
