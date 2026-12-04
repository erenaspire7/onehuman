// "My assistant": the person who vouched signs in with their wallet and sees what their assistants
// did, where they signed up, their trials and credits, and can pause one everywhere. Sign-in is a
// message signed by the account, checked against the account's keys on chain.
import {
  AccountAddress,
  type ConcordiumGRPCClient,
  verifyMessageSignature,
} from '@concordium/web-sdk'
import type { RegistryClient } from '@onehuman/chain/registry'
import { randomHex } from '@onehuman/core'
import { Hono, type Context } from 'hono'
import type { Connection } from './connector.ts'

export interface OwnerVerifier {
  ownerView(
    agentTokenId: string,
    ownerAccount: string,
  ): Promise<{
    vouched: boolean
    vouchedAt: number | null
    signUps: {
      platform: { id: string; name: string; origin: string }
      status: string
      verifiedBy: string | null
      at: number
    }[]
  }>
  revokePass(agentTokenId: string): Promise<boolean>
}

export interface OwnerDeps {
  registry: Pick<RegistryClient, 'agentsByOwner' | 'agent'>
  grpc: ConcordiumGRPCClient
  verifier: OwnerVerifier
  connections: Map<string, Connection>
  webOrigin: string
  /** Platform display name to origin, for reading credits. */
  platforms: Record<string, string>
  fetch: typeof fetch
  now?: () => number
}

const ACCOUNT = /^[1-9A-HJ-NP-Za-km-z]{40,60}$/
const CHALLENGE_TTL = 5 * 60 * 1000
const SESSION_TTL = 60 * 60 * 1000
const MAX_AGENTS = 20

export function createOwnerApp(deps: OwnerDeps) {
  const now = deps.now ?? Date.now
  // Kept in memory: a restart signs people out, which is fine for a short-lived session.
  const challenges = new Map<string, { account: string; expiresAt: number }>()
  const sessions = new Map<string, { account: string; expiresAt: number }>()

  const signedIn = (c: Context): string | null => {
    const token = (c.req.header('Authorization') ?? '').replace(/^Bearer /, '')
    const session = sessions.get(token)
    if (!session || session.expiresAt <= now()) return null
    return session.account
  }

  const connectionsOf = (account: string, agentTokenId: string) =>
    [...deps.connections.values()].filter(
      (c) => c.ownerAccount === account && c.agentTokenId === agentTokenId,
    )

  /** The trial and credits on each platform the hosted connector signed up to. */
  async function trials(connection: Connection) {
    return Promise.all(
      Object.entries(connection.accounts).map(async ([name, apiKey]) => {
        const origin = deps.platforms[name]
        if (!origin) return { platform: name, trial: null, credits: null }
        const response = await deps
          .fetch(`${origin}/v1/account`, { headers: { Authorization: `Bearer ${apiKey}` } })
          .catch(() => null)
        const account = response?.ok
          ? ((await response.json()) as { trial: 'small' | 'big'; credits: number })
          : null
        return { platform: name, trial: account?.trial ?? null, credits: account?.credits ?? null }
      }),
    )
  }

  const app = new Hono()

  // A one-time message for the wallet to sign.
  app.post('/v1/owner/challenge', async (c) => {
    const { account } = (await c.req.json().catch(() => ({}))) as { account?: string }
    if (!account || !ACCOUNT.test(account)) return c.json({ error: 'bad_request' }, 400)
    const message = `Sign in to OneHuman as ${account}.\nNonce: ${randomHex(16)}`
    challenges.set(message, { account, expiresAt: now() + CHALLENGE_TTL })
    return c.json({ message })
  })

  app.post('/v1/owner/session', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      message?: string
      signature?: Record<string, Record<string, string>>
    }
    const challenge = body.message ? challenges.get(body.message) : undefined
    if (!body.message || !challenge || challenge.expiresAt <= now() || !body.signature)
      return c.json({ error: 'unauthorized', message: 'Sign-in expired. Try again.' }, 401)
    challenges.delete(body.message)
    const info = await deps.grpc.getAccountInfo(AccountAddress.fromBase58(challenge.account))
    const ok = await verifyMessageSignature(body.message, body.signature as never, info).catch(
      () => false,
    )
    if (!ok) return c.json({ error: 'unauthorized', message: 'The signature did not match.' }, 401)
    const token = randomHex(32)
    sessions.set(token, { account: challenge.account, expiresAt: now() + SESSION_TTL })
    return c.json({ token, account: challenge.account })
  })

  // Every assistant the account owns in the Agent Registry, newest first.
  app.get('/v1/owner/assistants', async (c) => {
    const account = signedIn(c)
    if (!account) return c.json({ error: 'unauthorized' }, 401)
    const ids = (await deps.registry.agentsByOwner(account))
      .sort((a, b) => Number(b) - Number(a))
      .slice(0, MAX_AGENTS)
    const assistants = await Promise.all(
      ids.map(async (id) => {
        const hosted = connectionsOf(account, id)
        return {
          agentTokenId: id,
          hosted: hosted.length > 0,
          paused: hosted.some((h) => h.paused),
          setupUrl: hosted[0] ? `${deps.webOrigin}/setup?connect=${hosted[0].setupToken}` : null,
          trials: (await Promise.all(hosted.map(trials))).flat(),
          ...(await deps.verifier.ownerView(id, account)),
        }
      }),
    )
    return c.json({ account, assistants })
  })

  const mustOwn = async (c: Context) => {
    const account = signedIn(c)
    if (!account) return { error: c.json({ error: 'unauthorized' }, 401) }
    const id = c.req.param('id') ?? ''
    const agent = await deps.registry.agent(id)
    if (agent?.ownerAccount !== account) return { error: c.json({ error: 'not_yours' }, 403) }
    return { account, id }
  }

  // Pause: the pass is withdrawn, so no platform upgrades the assistant, and its hosted connector
  // stops signing up. Resuming re-opens the connector; vouching again restores the bigger trial.
  app.post('/v1/owner/assistants/:id/pause', async (c) => {
    const owned = await mustOwn(c)
    if ('error' in owned) return owned.error
    await deps.verifier.revokePass(owned.id)
    for (const h of connectionsOf(owned.account, owned.id)) h.paused = true
    return c.json({ paused: true })
  })

  app.post('/v1/owner/assistants/:id/resume', async (c) => {
    const owned = await mustOwn(c)
    if ('error' in owned) return owned.error
    for (const h of connectionsOf(owned.account, owned.id)) h.paused = false
    return c.json({ paused: false })
  })

  return app
}
