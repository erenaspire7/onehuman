import { describe, expect, it } from 'vitest'
import { signupMessage } from '@onehuman/core'
import { createApp } from '../src/http.ts'
import { OWNER, setup } from './fakes.ts'

const NIMBUS_KEY = 'nimbus-secret'
const QUILL_KEY = 'quill-secret'
const ADMIN_KEY = 'admin-secret'

async function harness() {
  const t = await setup()
  const app = createApp({
    verifier: t.verifier,
    platformKeys: new Map([
      [NIMBUS_KEY, 'nimbus'],
      [QUILL_KEY, 'quill'],
    ]),
    adminKey: ADMIN_KEY,
    webOrigin: 'http://web.test',
    publicConfig: { network: 'testnet' },
  })
  const call = async (
    method: string,
    path: string,
    opts: { key?: string; body?: unknown; origin?: string } = {},
  ) => {
    const response = await app.request(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.key && { Authorization: `Bearer ${opts.key}` }),
        ...(opts.origin && { Origin: opts.origin }),
      },
      ...(opts.body !== undefined && { body: JSON.stringify(opts.body) }),
    })
    return {
      status: response.status,
      json: (await response.json()) as Record<string, unknown>,
      headers: response.headers,
    }
  }
  return { ...t, call }
}

async function signUpOverHttp(
  h: Awaited<ReturnType<typeof harness>>,
  key: string,
  platformId: string,
) {
  const agentKey = await h.registerAgent('995')
  const { json } = await h.call('POST', '/v1/challenges', { key })
  const challenge = json.challenge as string
  const signature = await agentKey.sign(
    signupMessage({ platformId, agentTokenId: '995', challenge }),
  )
  return h.call('POST', '/v1/sessions', {
    key,
    body: { agentTokenId: '995', challenge, signature },
  })
}

describe('platform API', () => {
  it('opens a session for a signed-up agent', async () => {
    const h = await harness()
    const { status, json } = await signUpOverHttp(h, NIMBUS_KEY, 'nimbus')
    expect(status).toBe(201)
    expect(json).toMatchObject({ status: 'pending', agentTokenId: '995' })

    const read = await h.call('GET', `/v1/sessions/${json.id}`, { key: NIMBUS_KEY })
    expect(read.json.status).toBe('pending')
    const other = await h.call('GET', `/v1/sessions/${json.id}`, { key: QUILL_KEY })
    expect(other.status).toBe(404)
  })

  it('takes the platform from the API key, so a signature for one platform fails on another', async () => {
    const h = await harness()
    const agentKey = await h.registerAgent('995')
    const { json } = await h.call('POST', '/v1/challenges', { key: QUILL_KEY })
    const challenge = json.challenge as string
    const signature = await agentKey.sign(
      signupMessage({ platformId: 'nimbus', agentTokenId: '995', challenge }),
    )
    const result = await h.call('POST', '/v1/sessions', {
      key: QUILL_KEY,
      body: { agentTokenId: '995', challenge, signature },
    })
    expect(result).toMatchObject({ status: 403, json: { error: 'agent_not_authenticated' } })
  })

  it('needs a valid API key', async () => {
    const h = await harness()
    expect((await h.call('POST', '/v1/challenges')).status).toBe(401)
    expect((await h.call('POST', '/v1/challenges', { key: 'wrong' })).status).toBe(401)
  })

  it('rejects malformed input with 400', async () => {
    const h = await harness()
    const bad = await h.call('POST', '/v1/sessions', {
      key: NIMBUS_KEY,
      body: { agentTokenId: 'x', challenge: 'y', signature: 'z' },
    })
    expect(bad).toMatchObject({ status: 400, json: { error: 'bad_request' } })
    expect((await h.call('GET', '/v1/sessions/not-a-uuid', { key: NIMBUS_KEY })).status).toBe(400)
  })
})

describe('approval API', () => {
  it('walks the approval from the website and allows its origin', async () => {
    const h = await harness()
    const { json: session } = await signUpOverHttp(h, NIMBUS_KEY, 'nimbus')
    const view = await h.call('GET', `/v1/approvals/${session.id}`, { origin: 'http://web.test' })
    expect(view.json).toMatchObject({
      platform: { name: 'Nimbus' },
      agentTokenId: '995',
      ownerAccount: OWNER,
    })
    expect(view.headers.get('access-control-allow-origin')).toBe('http://web.test')

    const { json } = await h.call('POST', `/v1/approvals/${session.id}/request`)
    const nonce = (json.request as { nonce: string }).nonce
    const presentation = {
      account: OWNER,
      document: { issuer: 'DK', documentNumber: '1' },
      nonce,
      connectionId: session.id,
    }
    const done = await h.call('POST', `/v1/approvals/${session.id}/presentation`, {
      body: { presentation },
    })
    expect(done).toMatchObject({ status: 200, json: { status: 'verified' } })

    const again = await h.call('POST', `/v1/approvals/${session.id}/presentation`, {
      body: { presentation },
    })
    expect(again).toMatchObject({ status: 409, json: { error: 'session_closed' } })
  })

  it('reports proof failures as 422 with the reason', async () => {
    const h = await harness()
    const { json: session } = await signUpOverHttp(h, NIMBUS_KEY, 'nimbus')
    await h.call('POST', `/v1/approvals/${session.id}/request`)
    const result = await h.call('POST', `/v1/approvals/${session.id}/presentation`, {
      body: { presentation: { nonce: 'wrong', connectionId: session.id } },
    })
    expect(result).toMatchObject({ status: 422, json: { error: 'proof_context_mismatch' } })
  })

  it('serves public config to the website', async () => {
    const h = await harness()
    expect((await h.call('GET', '/v1/config')).json).toEqual({ network: 'testnet' })
  })
})

describe('operator API', () => {
  it('revokes a pass with the admin key only', async () => {
    const h = await harness()
    expect((await h.call('DELETE', '/v1/passes/995', { key: NIMBUS_KEY })).status).toBe(401)
    expect((await h.call('DELETE', '/v1/passes/995', { key: ADMIN_KEY })).json).toEqual({
      revoked: false,
    })
  })
})
