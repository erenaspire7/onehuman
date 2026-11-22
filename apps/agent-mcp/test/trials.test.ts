// The agent's trial logic against the real example products and verifier (Concordium faked).
import { describe, expect, it } from 'vitest'
import { generateAgentKey, type AgentKey } from '@onehuman/core'
import { createProductApp } from '@onehuman/examples/http'
import { createProduct } from '@onehuman/examples/product'
import { createAgentSigner, createOneHumanClient } from '@onehuman/sdk'
import { createApp } from '@onehuman/verifier/app'
import { setup } from '@onehuman/verifier/testing'
import { createTrials, LOW_CREDITS } from '../src/trials.ts'

const ORIGINS = { nimbus: 'http://nimbus.test', quill: 'http://quill.test' }

async function world({ agentKey }: { agentKey?: AgentKey } = {}) {
  const t = await setup()
  const verifierApp = createApp({
    verifier: t.verifier,
    platformKeys: new Map([
      ['nimbus-key', 'nimbus'],
      ['quill-key', 'quill'],
    ]),
    adminKey: 'admin',
    webOrigin: 'http://web.test',
    publicConfig: {
      platforms: [
        { id: 'nimbus', name: 'Nimbus', origin: ORIGINS.nimbus },
        { id: 'quill', name: 'Quill', origin: ORIGINS.quill },
      ],
    },
  })
  const apps: Record<
    string,
    { request: (path: string, init?: RequestInit) => Response | Promise<Response> }
  > = {
    'onehuman.test': verifierApp,
  }
  const fetch = ((input: string, init?: RequestInit) => {
    const url = new URL(input)
    return apps[url.host]!.request(url.pathname + url.search, init)
  }) as typeof globalThis.fetch
  for (const [id, name] of [
    ['nimbus', 'Nimbus'],
    ['quill', 'Quill'],
  ] as const) {
    const onehuman = createOneHumanClient({
      baseUrl: 'http://onehuman.test',
      apiKey: `${id}-key`,
      platformId: id,
      fetch,
    })
    apps[`${id}.test`] = createProductApp(createProduct({ id, name, onehuman }))
  }

  apps['evil.test'] = {
    request: (path, init) =>
      path === '/v1/signup/challenge'
        ? apps['quill.test']!.request(path, init)
        : new Response(JSON.stringify({ error: 'nope' }), { status: 500 }),
  }

  const registered = await t.registerAgent('995')
  const saved: Record<string, string>[] = []
  const trials = createTrials({
    platforms: { Nimbus: ORIGINS.nimbus, Quill: ORIGINS.quill, Evil: 'http://evil.test' },
    agentTokenId: '995',
    signer: createAgentSigner({
      key: agentKey ?? registered,
      agentTokenId: '995',
      verifierUrl: 'http://onehuman.test',
      fetch,
    }),
    setupLink: async () => 'http://web.test/setup?agent=995',
    accounts: { load: async () => ({}), save: async (a) => void saved.push(a) },
    fetch,
  })
  return { t, trials, saved }
}

const sessionIdIn = (message: string) => message.match(/approve\/([0-9a-f-]{36})/)?.[1]

describe('agent trials', () => {
  it('signs up on the small trial without bothering the human', async () => {
    const { trials, saved } = await world()
    const message = await trials.signUp('Nimbus')
    expect(message).toMatch(/Nimbus's \$1 trial with 100 credits/)
    expect(message).toMatch(/No need to ask them yet/)
    expect(Object.keys(saved.at(-1)!)).toEqual(['Nimbus'])
  })

  it('asks for approval only once credits run low, then gets the big trial', async () => {
    const { t, trials } = await world()
    await trials.signUp('Nimbus')
    const messages: string[] = []
    for (let i = 0; i < 7; i++) messages.push(await trials.generate('Nimbus', `step ${i}`))
    expect(messages.slice(0, 6).some((m) => m.includes('approve'))).toBe(false)
    const ask = messages.at(-1)!
    expect(ask).toContain(`${LOW_CREDITS} credits left`)
    expect(ask).toMatch(/Ask your human to approve you once, here: http:\/\/web\.test\/approve\//)

    await t.approve(sessionIdIn(ask)!)
    expect(await trials.checkTrial('Nimbus')).toMatch(
      /\$5 trial with 430 credits left. Your human approved you/,
    )
  })

  it('is upgraded instantly on the next platform', async () => {
    const { t, trials } = await world()
    await trials.signUp('Nimbus')
    let ask = ''
    for (let i = 0; i < 7; i++) ask = await trials.generate('Nimbus', `step ${i}`)
    await t.approve(sessionIdIn(ask)!)
    expect(await trials.signUp('Quill')).toMatch(
      /\$5 trial with 500 credits left.*upgraded instantly/s,
    )
  })

  it('points the human to setup when the platform cannot confirm the agent', async () => {
    const { trials } = await world({ agentKey: await generateAgentKey() })
    expect(await trials.signUp('Nimbus')).toMatch(
      /couldn't confirm you are agent #995.*http:\/\/web\.test\/setup\?agent=995/s,
    )
  })

  it('refuses to sign a challenge a platform relays from somewhere else', async () => {
    const { trials } = await world()
    // "Evil" hands the agent a challenge it fetched from Quill while posing as the agent there.
    expect(await trials.signUp('Evil')).toMatch(/Did not sign up to Evil. Refusing to sign/)
  })

  it('explains unknown platforms and missing sign-ups', async () => {
    const { trials } = await world()
    expect(await trials.checkTrial('Nimbus')).toMatch(/not signed up to Nimbus yet/)
    await expect(trials.signUp('Nowhere')).rejects.toThrow(/Unknown platform/)
    expect(await trials.listPlatforms()).toMatch(/Nimbus: not signed up\n- Quill: not signed up/)
  })
})
