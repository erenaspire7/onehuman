// The verifier's HTTP API. Runtime-neutral (Hono on Web standards), so the same app serves from
// Node locally and from a Cloudflare Worker later.
import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { toHex, utf8 } from '@onehuman/core'
import { VerifierError, type ErrorCode, type Verifier } from './service.ts'

export interface HttpConfig {
  verifier: Verifier
  /** API keys to platform ids. Keys are compared by their SHA-256 hash. */
  platformKeys: Map<string, string>
  /** For operator actions, such as revoking a pass. */
  adminKey: string
  /** The website, which calls the approval routes from the browser. */
  webOrigin: string
  /** Public settings the website needs. */
  publicConfig: Record<string, unknown>
}

const STATUS: Record<string, 400 | 401 | 403 | 404 | 409 | 410 | 422> = {
  bad_request: 400,
  unauthorized: 401,
  challenge_invalid: 401,
  agent_not_found: 404,
  agent_inactive: 403,
  agent_key_missing: 403,
  agent_not_authenticated: 403,
  wrong_account: 403,
  session_not_found: 404,
  session_closed: 409,
  request_not_issued: 409,
  owner_changed: 409,
  session_expired: 410,
}

class HttpError extends Error {
  constructor(
    readonly code: 'bad_request' | 'unauthorized',
    message: string = code,
  ) {
    super(message)
  }
}

async function sha256Hex(text: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(text))))
}

function bearer(c: Context): string | null {
  const header = c.req.header('Authorization') ?? ''
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null
}

async function body(c: Context): Promise<Record<string, unknown>> {
  const json = await c.req.json().catch(() => null)
  if (!json || typeof json !== 'object' || Array.isArray(json))
    throw new HttpError('bad_request', 'Expected a JSON object.')
  return json as Record<string, unknown>
}

function text(value: unknown, name: string, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value))
    throw new HttpError('bad_request', `Invalid ${name}.`)
  return value
}

const TOKEN_ID = /^[0-9]{1,20}$/
const HEX_64 = /^[0-9a-f]{64}$/
const HEX_128 = /^[0-9a-fA-F]{128}$/
const UUID = /^[0-9a-f-]{36}$/

export function createApp(config: HttpConfig) {
  const { verifier } = config
  const keyHashes = new Map<string, string>()
  const ready = (async () => {
    for (const [key, platformId] of config.platformKeys)
      keyHashes.set(await sha256Hex(key), platformId)
  })()
  const adminHash = sha256Hex(config.adminKey)

  async function platformOf(c: Context): Promise<string> {
    await ready
    const key = bearer(c)
    const platformId = key ? keyHashes.get(await sha256Hex(key)) : undefined
    if (!platformId) throw new HttpError('unauthorized')
    return platformId
  }

  const app = new Hono()

  app.onError((error, c) => {
    if (error instanceof VerifierError || error instanceof HttpError) {
      const status = STATUS[error.code] ?? (error.code.startsWith('proof_') ? 422 : 400)
      return c.json(
        { error: error.code as ErrorCode | HttpError['code'], message: error.message },
        status,
      )
    }
    console.error(error)
    return c.json({ error: 'internal', message: 'Something went wrong.' }, 500)
  })

  app.get('/health', (c) => c.json({ ok: true }))

  // ---- Platforms (server to server, API key) ----

  app.post('/v1/challenges', async (c) =>
    c.json(await verifier.createChallenge(await platformOf(c)), 201),
  )

  app.post('/v1/sessions', async (c) => {
    const platformId = await platformOf(c)
    const input = await body(c)
    const session = await verifier.openSession(platformId, {
      agentTokenId: text(input.agentTokenId, 'agentTokenId', TOKEN_ID),
      challenge: text(input.challenge, 'challenge', HEX_64),
      signature: text(input.signature, 'signature', HEX_128),
    })
    return c.json(session, 201)
  })

  app.get('/v1/sessions/:id', async (c) => {
    const platformId = await platformOf(c)
    return c.json(
      await verifier.getSession(platformId, text(c.req.param('id'), 'session id', UUID)),
    )
  })

  // ---- The person approving (from the website, in the browser) ----

  const site = new Hono()
  site.use('*', cors({ origin: config.webOrigin, allowMethods: ['GET', 'POST'] }))
  site.get('/config', (c) => c.json(config.publicConfig))
  site.get('/approvals/:id', async (c) =>
    c.json(await verifier.approvalView(text(c.req.param('id'), 'approval id', UUID))),
  )
  site.post('/approvals/:id/request', async (c) =>
    c.json({ request: await verifier.issueRequest(text(c.req.param('id'), 'approval id', UUID)) }),
  )
  site.post('/approvals/:id/presentation', async (c) => {
    const id = text(c.req.param('id'), 'approval id', UUID)
    const { presentation } = await body(c)
    if (!presentation || typeof presentation !== 'object')
      throw new HttpError('bad_request', 'Missing presentation.')
    return c.json(await verifier.submitPresentation(id, presentation))
  })
  app.route('/v1', site)

  // ---- Operator ----

  app.delete('/v1/passes/:agentTokenId', async (c) => {
    const key = bearer(c)
    if (!key || (await sha256Hex(key)) !== (await adminHash)) throw new HttpError('unauthorized')
    const revoked = await verifier.revokePass(
      text(c.req.param('agentTokenId'), 'agentTokenId', TOKEN_ID),
    )
    return c.json({ revoked })
  })

  return app
}
