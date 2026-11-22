import { describe, expect, it } from 'vitest'
import { newPass, usePass, type Pass } from './pass.ts'

const DAY = 24 * 60 * 60 * 1000
const policy = { maxPlatforms: 2, windowMs: 30 * DAY }
const owner = 'owner-account'

function useOn(pass: Pass, platformId: string, now: number) {
  return usePass(pass, { ownerAccount: owner, platformId, now }, policy)
}

describe('passes', () => {
  it('upgrades the agent on new platforms up to the limit', () => {
    let pass = newPass('995', owner, 'person', 0)
    for (const platform of ['nimbus', 'quill']) {
      const decision = useOn(pass, platform, DAY)
      expect(decision.ok).toBe(true)
      if (decision.ok) pass = decision.pass
    }
    expect(useOn(pass, 'atlas', DAY)).toEqual({ ok: false, reason: 'platform_limit' })
  })

  it("doesn't count a platform twice", () => {
    let pass = newPass('995', owner, 'person', 0)
    for (const platform of ['nimbus', 'quill', 'nimbus']) {
      const decision = useOn(pass, platform, DAY)
      expect(decision.ok).toBe(true)
      if (decision.ok) pass = decision.pass
    }
  })

  it('frees up room once old uses leave the window', () => {
    let pass = newPass('995', owner, 'person', 0)
    for (const platform of ['nimbus', 'quill']) {
      const decision = useOn(pass, platform, DAY)
      if (decision.ok) pass = decision.pass
    }
    const later = useOn(pass, 'atlas', 32 * DAY)
    expect(later.ok).toBe(true)
    if (later.ok) expect(later.pass.uses.map((u) => u.platformId)).toEqual(['atlas'])
  })

  it('is void once the agent has a new owner', () => {
    const pass = newPass('995', owner, 'person', 0)
    expect(
      usePass(pass, { ownerAccount: 'someone-else', platformId: 'nimbus', now: DAY }, policy),
    ).toEqual({
      ok: false,
      reason: 'owner_changed',
    })
  })

  it("doesn't change the pass it was given", () => {
    const pass = newPass('995', owner, 'person', 0)
    useOn(pass, 'nimbus', DAY)
    expect(pass.uses).toEqual([])
  })
})
