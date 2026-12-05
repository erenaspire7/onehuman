import { describe, expect, it } from 'vitest'
import { compare } from './savings.ts'

const base = { realUsers: 1000, farmedAccounts: 5000, coverage: 0.2, boughtIds: 0 }
const byKey = (a: typeof base) => Object.fromEntries(compare(a).map((o) => [o.key, o]))

describe('savings model', () => {
  it('prices the three approaches', () => {
    const o = byKey(base)
    expect(o.none).toMatchObject({ cost: 30_000, fullTrials: 1000 })
    expect(o.drip).toMatchObject({ cost: 6_000, fullTrials: 0 })
    // 6,000 sign-ups at $1, plus 200 verified people at $4 more. Verifying is free.
    expect(o.onehuman).toMatchObject({ cost: 6_800, fullTrials: 200 })
  })

  it('charges for farmers who verify with bought IDs, without counting them as real users', () => {
    const o = byKey({ ...base, boughtIds: 0.1 })
    expect(o.onehuman?.cost).toBe(6_800 + 500 * 4)
    expect(o.onehuman?.fullTrials).toBe(200)
  })

  it('matches the small trial for all when nobody can verify', () => {
    const o = byKey({ ...base, coverage: 0 })
    expect(o.onehuman?.cost).toBe(o.drip?.cost)
  })
})
