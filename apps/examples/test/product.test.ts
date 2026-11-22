// Runs the example products against the real verifier app (Concordium faked).
import { describe, expect, it } from 'vitest'
import { createApp } from '@onehuman/verifier/app'
import { setup } from '@onehuman/verifier/testing'
import { generateAgentKey, signupMessage, type AgentKey } from '@onehuman/core'
import { createOneHumanClient } from '@onehuman/sdk'
import { createProduct, TRIALS } from '../src/product.ts'

async function world() {
  const t = await setup()
  const app = createApp({
    verifier: t.verifier,
    platformKeys: new Map([
      ['nimbus-key', 'nimbus'],
      ['quill-key', 'quill'],
    ]),
    adminKey: 'admin',
    webOrigin: 'http://web.test',
    publicConfig: {},
  })
  const fetch = ((input: string, init?: RequestInit) =>
    app.request(input.replace('http://onehuman.test', ''), init)) as typeof globalThis.fetch
  const product = (id: string, name: string) =>
    createProduct({
      id,
      name,
      onehuman: createOneHumanClient({
        baseUrl: 'http://onehuman.test',
        apiKey: `${id}-key`,
        platformId: id,
        fetch,
      }),
    })

  async function agentSignsUp(p: ReturnType<typeof product>, tokenId: string, key: AgentKey) {
    const { platformId, challenge } = await p.challenge()
    const signature = await key.sign(
      signupMessage({ platformId, agentTokenId: tokenId, challenge }),
    )
    return p.signUp({ agentTokenId: tokenId, challenge, signature })
  }
  return {
    t,
    product,
    agentSignsUp,
    nimbus: product('nimbus', 'Nimbus'),
    quill: product('quill', 'Quill'),
  }
}

describe('example product', () => {
  it('gives anyone the small trial, and stops at zero credits', async () => {
    const { nimbus } = await world()
    const { apiKey, trial, credits } = await nimbus.signUp()
    expect({ trial, credits }).toEqual({ trial: 'small', credits: TRIALS.small })
    for (let i = 0; i < TRIALS.small / TRIALS.costPerCall; i++) await nimbus.complete(apiKey, 'hi')
    await expect(nimbus.complete(apiKey, 'hi')).rejects.toMatchObject({ code: 'out_of_credits' })
  })

  it('upgrades an agent once its owner approves', async () => {
    const { t, nimbus, agentSignsUp } = await world()
    const key = await t.registerAgent('995')
    const account = await agentSignsUp(nimbus, '995', key)
    expect(account).toMatchObject({ trial: 'small', verification: { status: 'pending' } })

    const sessionId = (account.verification as { sessionId: string }).sessionId
    await t.approve(sessionId)
    expect(await nimbus.account(account.apiKey)).toMatchObject({
      trial: 'big',
      credits: TRIALS.big,
      verification: { status: 'verified', via: 'approval' },
    })
    expect(nimbus.events().map((e) => e.kind)).toEqual(['signup', 'approval_requested', 'upgraded'])
  })

  it('picks up an approval in the background, before the agent calls again', async () => {
    const { t, nimbus, agentSignsUp } = await world()
    const key = await t.registerAgent('995')
    const account = await agentSignsUp(nimbus, '995', key)
    await t.approve((account.verification as { sessionId: string }).sessionId)
    expect(nimbus.stats().bigTrials).toBe(0)
    await nimbus.refreshPending()
    expect(nimbus.stats()).toMatchObject({ bigTrials: 1, awaitingApproval: 0 })
  })

  it('upgrades the agent elsewhere instantly after one approval', async () => {
    const { t, nimbus, quill, agentSignsUp } = await world()
    const key = await t.registerAgent('995')
    const first = await agentSignsUp(nimbus, '995', key)
    await t.approve((first.verification as { sessionId: string }).sessionId)
    expect(await agentSignsUp(quill, '995', key)).toMatchObject({
      trial: 'big',
      verification: { status: 'verified', via: 'pass' },
    })
  })

  it('gives one person one big trial, even with a second agent', async () => {
    const { t, nimbus, agentSignsUp } = await world()
    const a = await agentSignsUp(nimbus, '995', await t.registerAgent('995'))
    const b = await agentSignsUp(nimbus, '996', await t.registerAgent('996', 'other-account'))
    await t.approve((a.verification as { sessionId: string }).sessionId)
    await t.approve((b.verification as { sessionId: string }).sessionId, 'other-account')
    expect((await nimbus.account(a.apiKey)).trial).toBe('big')
    expect(await nimbus.account(b.apiKey)).toMatchObject({
      trial: 'small',
      verification: { status: 'already_claimed' },
    })
    expect(nimbus.stats()).toMatchObject({ bigTrials: 1, repeatClaimsRefused: 1 })
  })

  it('keeps impersonators on the small trial and counts them', async () => {
    const { t, nimbus, agentSignsUp } = await world()
    await t.registerAgent('995')
    const account = await agentSignsUp(nimbus, '995', await generateAgentKey())
    expect(account).toMatchObject({
      trial: 'small',
      verification: { status: 'refused', reason: 'agent_not_authenticated' },
    })
    expect(nimbus.stats().impersonatorsRefused).toBe(1)
    expect(nimbus.events().map((e) => e.kind)).toEqual(['impersonator_refused'])
  })

  it('renews an approval that expired', async () => {
    const { t, nimbus, agentSignsUp } = await world()
    const key = await t.registerAgent('995')
    const account = await agentSignsUp(nimbus, '995', key)
    t.advance(25 * 60 * 60 * 1000)
    expect((await nimbus.account(account.apiKey)).verification.status).toBe('expired')

    const { platformId, challenge } = await nimbus.challenge()
    const signature = await key.sign(signupMessage({ platformId, agentTokenId: '995', challenge }))
    const renewed = await nimbus.renewVerification(account.apiKey, {
      agentTokenId: '995',
      challenge,
      signature,
    })
    expect(renewed.verification.status).toBe('pending')
  })
})
