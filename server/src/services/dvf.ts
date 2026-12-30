import { parseDvf, type Sale } from '../domain/agency.js'

/** Ventes réelles publiées par l'État (« Demandes de valeurs foncières » géolocalisées, data.gouv.fr), par commune. */
const cache = new Map<string, { at: number; sales: Sale[] }>()
const DAY = 86_400_000

async function year(insee: string, y: number): Promise<Sale[]> {
  const dep = insee.startsWith('97') ? insee.slice(0, 3) : insee.slice(0, 2)
  const res = await fetch(`https://files.data.gouv.fr/geo-dvf/latest/csv/${y}/communes/${dep}/${insee}.csv`, { signal: AbortSignal.timeout(12_000) })
  if (res.status === 404 || res.status === 403) return []
  if (!res.ok) throw new Error(`DVF ${res.status}`)
  return parseDvf(await res.text())
}

export async function salesOf(insee: string, now = new Date()): Promise<Sale[]> {
  if (!/^(\d{5}|2[AB]\d{3})$/.test(insee)) return []
  const hit = cache.get(insee)
  if (hit && Date.now() - hit.at < 7 * DAY) return hit.sales
  const y = now.getUTCFullYear()
  const parts = await Promise.all([y, y - 1, y - 2, y - 3].map((v) => year(insee, v)))
  const sales = parts.flat()
  cache.set(insee, { at: Date.now(), sales })
  if (cache.size > 60) cache.delete(cache.keys().next().value!)
  return sales
}
