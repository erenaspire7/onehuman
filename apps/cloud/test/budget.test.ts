import { describe, expect, it } from 'vitest'
import { balanceMicro, newBudget, recordPayment, refusal } from '../src/budget.ts'

const DEC = Date.parse('2026-12-05T12:00:00Z')
const JAN = Date.parse('2027-01-02T12:00:00Z')

describe('budget', () => {
  it('refuses with no cap, past the cap, or past the balance', () => {
    const b = newBudget()
    expect(refusal(b, 500_000, DEC)).toBe('no_cap')
    b.capMicro = 1_000_000
    expect(refusal(b, 500_000, DEC)).toBe('no_funds')
    b.depositedMicro = 5_000_000
    expect(refusal(b, 500_000, DEC)).toBeNull()
    recordPayment(b, {
      at: DEC,
      platform: 'Nimbus',
      micro: 500_000,
      credits: 100,
      transaction: 'a',
    })
    recordPayment(b, {
      at: DEC,
      platform: 'Nimbus',
      micro: 500_000,
      credits: 100,
      transaction: 'b',
    })
    expect(refusal(b, 500_000, DEC)).toBe('over_cap')
    expect(balanceMicro(b)).toBe(4_000_000)
  })

  it('starts each month with nothing spent against the cap', () => {
    const b = { ...newBudget(), capMicro: 500_000, depositedMicro: 5_000_000 }
    recordPayment(b, {
      at: DEC,
      platform: 'Nimbus',
      micro: 500_000,
      credits: 100,
      transaction: 'a',
    })
    expect(refusal(b, 500_000, DEC)).toBe('over_cap')
    expect(refusal(b, 500_000, JAN)).toBeNull()
  })
})
