import { describe, expect, it } from 'vitest'
import { AGENCY, CLIENT, FEATURES, KYC, SEARCH, SELLER_PROFILE } from './fields'
import { day, eur, num, plain, setIn } from './ui'

const flat = (s: string) => s.replace(/\s/g, ' ')

describe('affichage et saisie', () => {
  it('écrit les montants et les dates à la française', () => {
    expect(flat(eur(19_500_000))).toBe('195 000 €')
    expect(eur(null)).toBe('')
    expect(day('2026-12-30')).toBe('30/12/2026')
  })
  it('cherche sans tenir compte des accents ni des majuscules', () => expect(plain('Véra ÉTÉ')).toBe('vera ete'))
  it('lit un nombre, ou rien', () => {
    expect(num('')).toBeNull()
    expect(num('52')).toBe(52)
  })
  it('range une réponse au bon endroit sans toucher au reste', () => {
    const before = { address: { city: 'Agde' }, kind: 'HOUSE' }
    expect(setIn(before, 'address.extra', 'Bât. B')).toEqual({ address: { city: 'Agde', extra: 'Bât. B' }, kind: 'HOUSE' })
    expect(before.address).toEqual({ city: 'Agde' })
  })
  it('chaque champ des fiches a un intitulé', () => {
    for (const f of [...AGENCY, ...CLIENT, ...FEATURES, ...KYC, ...SEARCH, ...SELLER_PROFILE]) expect(f.l.trim(), f.k).not.toBe('')
  })
})
