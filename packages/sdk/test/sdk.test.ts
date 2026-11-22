// Runs the SDK against the real verifier app (with Concordium faked), so the two can't drift.
import { describe, expect, it } from 'vitest'
import { createApp } from '@onehuman/verifier/app'
import { setup } from '@onehuman/verifier/testing'
import {
  ChallengeRefused,
  createAgentSigner,
  createOneHumanClient,
  OneHumanError,
} from '../src/index.ts'

const PLATFORMS = [
  { id: 'nimbus', name: 'Nimbus', origin: 'http://nimbus.test' },
  { id: 'quill', name: 'Quill', origin: 'http://quill.test' },
]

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
    publicConfig: { platforms: PLATFORMS },
  })
  const fetch = ((input: string, init?: RequestInit) =>
    app.request(input.replace('http://onehuman.test', ''), init)) as typeof globalThis.fetch
  const platform = (id: string) =>
    createOneHumanClient({
      baseUrl: 'http://onehuman.test',
      apiKey: `${id}-key`,
      platformId: id,
      fetch,
    })
  const agentKey = await t.registerAgent('995')
  const agent = createAgentSigner({
    key: agentKey,
    agentTokenId: '995',
    verifierUrl: 'http://onehuman.test',
    fetch,
  })
  return { t, platform, agent }
}

describe('sdk', () => {
  it('signs up an agent: challenge, signature, session', async () => {
    const { platform, agent } = await world()
    const nimbus = platform('nimbus')
    const challenge = await nimbus.createChallenge()
    expect(challenge.platformId).toBe('nimbus')
    const proof = await agent.signChallenge({
      platformUrl: 'http://nimbus.test/v1/signup',
      ...challenge,
    })
    const session = await nimbus.openSession(proof)
    expect(session).toMatchObject({ status: 'pending', agentTokenId: '995' })
    expect((await nimbus.getSession(session.id)).approvalUrl).toContain(session.id)
  })

  it('makes the agent refuse a challenge relayed from another platform', async () => {
    const { platform, agent } = await world()
    // Nimbus poses as the agent at Quill, then asks the agent to sign Quill's challenge.
    const quillChallenge = await platform('quill').createChallenge()
    await expect(
      agent.signChallenge({ platformUrl: 'http://nimbus.test', ...quillChallenge }),
    ).rejects.toThrow(ChallengeRefused)
    await expect(
      agent.signChallenge({
        platformUrl: 'http://nimbus.test',
        platformId: 'unknown',
        challenge: 'ab'.repeat(32),
      }),
    ).rejects.toThrow(ChallengeRefused)
  })

  it('surfaces OneHuman errors with their code and status', async () => {
    const { platform } = await world()
    const nimbus = platform('nimbus')
    const { challenge } = await nimbus.createChallenge()
    const error = await nimbus
      .openSession({ agentTokenId: '995', challenge, signature: 'ab'.repeat(64) })
      .catch((e) => e)
    expect(error).toBeInstanceOf(OneHumanError)
    expect(error).toMatchObject({ code: 'agent_not_authenticated', status: 403 })
  })
})
