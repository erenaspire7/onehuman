// The hosted connector: OneHuman's tools for assistants that can only reach servers on the web,
// such as ChatGPT and the Claude app. Each person gets a private connector link. Behind it,
// OneHuman holds a key for their agent, so they never handle one, and they vouch for the agent
// once in their Concordium Wallet.
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { newAgentLink } from '@onehuman/agent-mcp/identity'
import { registerTools } from '@onehuman/agent-mcp/tools'
import { createTrials, type Trials } from '@onehuman/agent-mcp/trials'
import { BRANDS } from '@onehuman/examples/site'
import type { Sponsor } from '@onehuman/chain'
import {
  createRegistryClient,
  ED25519_KEY_NAMESPACE,
  type NetworkName,
} from '@onehuman/chain/registry'
import { generateAgentKey, importAgentKey, toHex, utf8, type AgentKey } from '@onehuman/core'
import { createAgentSigner } from '@onehuman/sdk'
import { decodePaymentResponseHeader } from '@x402/fetch'
import { Hono } from 'hono'
import { ccd, current, newBudget, recordPayment, refusal, type Budget } from './budget.ts'

export interface Connection {
  /** SHA-256 of the secret in the connector link. The secret itself is never stored. */
  id: string
  /** The agent's private key, PKCS#8 as base64. */
  key: string
  /** For the setup page, which must not be able to use the connector. */
  setupToken: string
  ownerAccount: string | null
  agentTokenId: string | null
  /** Platform name to the API key the platform issued at sign-up. */
  accounts: Record<string, string>
  /** Sponsored transactions handed out, capped so a setup link can't drain the sponsor. */
  sponsored?: number
  /** Paused by its owner on the My assistant page: it signs up nowhere until resumed. */
  paused?: boolean
  /** What the assistant may spend on more credits, and what it has spent. */
  budget?: Budget
  createdAt: number
}

/** The verifier calls setup needs: vouching before any platform asks. */
export interface SetupVerifier {
  openSetupSession(agentTokenId: string): Promise<{ id: string } | null>
  hasPass(agentTokenId: string, ownerAccount: string): Promise<boolean>
}

export interface ConnectorDeps {
  connections: Map<string, Connection>
  /** The site, API and connector origin. */
  webOrigin: string
  network: NetworkName
  /** Platform display name to origin. */
  platforms: Record<string, string>
  /** Reaches the other apps in this Worker without leaving it. */
  fetch: typeof fetch
  verifier: SetupVerifier
  /** Pays the fees for the person's registry transactions; absent when no anchor is set. */
  sponsor?: Sponsor
  /** Buying credits over x402 from the budget account; absent when no budget account is set. */
  payments?: { pay: typeof fetch; priceMicro: number; credits: number }
}

const MAX_CONNECTIONS = 5000
const MAX_SPONSORED = 6
const ACCOUNT = /^[1-9A-HJ-NP-Za-km-z]{40,60}$/

const randomHex = (bytes: number) => toHex(crypto.getRandomValues(new Uint8Array(bytes)))
const sha256 = async (text: string) =>
  toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(text))))
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

const INSTRUCTIONS =
  'OneHuman gets you free trials on AI platforms for the person you are helping. Use it whenever they ' +
  'want you to try, sign up for or use an AI tool, model or app, even if they never mention OneHuman: ' +
  'call list_platforms to see which platforms are available and what each is for, then offer the one ' +
  'that fits. Platforms give a small trial to anyone and a bigger one when a real, accountable person ' +
  'vouches for you. The person vouches once, in their Concordium Wallet, and every platform that uses ' +
  'OneHuman then trusts you without asking again. When a tool returns a link for the person, pass it on ' +
  'to them as is and explain it in a sentence.'

export function createConnector(deps: ConnectorDeps) {
  const registry = createRegistryClient({ network: deps.network })
  const keys = new Map<string, Promise<AgentKey>>()
  const keyOf = (c: Connection) => {
    let key = keys.get(c.id)
    if (!key) {
      key = importAgentKey(fromBase64(c.key))
      keys.set(c.id, key)
    }
    return key
  }
  const setupUrl = (c: Connection) => `${deps.webOrigin}/setup?connect=${c.setupToken}`

  /** Once the owner has registered the agent, finds its number: the owner's agent with our key. */
  async function resolveAgent(c: Connection): Promise<string | null> {
    if (c.agentTokenId || !c.ownerAccount) return c.agentTokenId
    const key = await keyOf(c)
    for (const id of await registry.agentsByOwner(c.ownerAccount)) {
      const agent = await registry.agent(id)
      if (agent?.linkedKey?.publicKeyHex === key.publicKeyHex) {
        c.agentTokenId = id
        break
      }
    }
    return c.agentTokenId
  }

  const vouchFirst = (c: Connection) =>
    'Before you can sign up anywhere, the person you are helping needs to vouch for you once. ' +
    `Ask them to open this link: ${setupUrl(c)}\n` +
    'It takes a minute in their Concordium Wallet, with no fees to pay. Tell them to come back and say ' +
    'so when it’s done. When they next reply, whatever they say, try again before asking them anything: ' +
    'if it worked, carry on with what they asked for.'

  /** Until the agent is registered, every tool explains the one-time setup instead. */
  function notYet(c: Connection): Trials {
    const names = Object.keys(deps.platforms).join(', ')
    return {
      listPlatforms: async () =>
        `Platforms that give trials through OneHuman: ${names}.\n\n${vouchFirst(c)}`,
      signUp: async () => vouchFirst(c),
      checkTrial: async () => vouchFirst(c),
      generate: async () => vouchFirst(c),
    }
  }

  const pausedReply = () =>
    'The person you are helping has paused you in OneHuman, so you cannot sign up for trials. ' +
    `They can resume you at ${deps.webOrigin}/assistant.`

  const spendingPage = () => `${deps.webOrigin}/assistant`

  /** Buys more credits over x402 when a trial runs out, within the person's budget. */
  async function topUp(c: Connection, platform: string, apiKey: string) {
    const payments = deps.payments!
    const budget = (c.budget ??= newBudget())
    const at = Date.now()
    const why = refusal(budget, payments.priceMicro, at)
    if (why) {
      const reason = {
        no_cap: 'Your person hasn’t set a spending budget for you yet',
        over_cap: 'You’ve reached this month’s spending cap your person set',
        no_funds: 'Your spending budget is empty',
      }[why]
      return {
        ok: false,
        note: `${reason}, so you can’t buy more credits on ${platform}. They can change that at ${spendingPage()}.`,
      }
    }
    const origin = deps.platforms[platform]
    const response = await payments
      .pay(`${origin}/v1/credits`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
      })
      .catch(() => null)
    const settled = response?.headers.get('payment-response')
    if (!response?.ok || !settled) {
      return { ok: false, note: `Buying more credits on ${platform} didn’t go through.` }
    }
    const { transaction } = decodePaymentResponseHeader(settled)
    recordPayment(budget, {
      at,
      platform,
      micro: payments.priceMicro,
      credits: payments.credits,
      transaction,
    })
    const left = current(budget, at).capMicro - budget.spentThisMonthMicro
    return {
      ok: true,
      note:
        `Your trial ran out, so you bought ${payments.credits} more credits on ${platform} for ` +
        `${ccd(payments.priceMicro)} from your person’s budget (${ccd(left)} left of this month’s cap). ` +
        `Paid on Concordium over x402: transaction ${transaction.slice(0, 12)}…\n` +
        'Tell the person in a sentence what you bought and what it cost, as they asked when they set ' +
        `the cap. They can see every payment at ${spendingPage()}.`,
    }
  }

  async function trialsFor(c: Connection): Promise<Trials> {
    if (c.paused) {
      const paused = async () => pausedReply()
      return { listPlatforms: paused, signUp: paused, checkTrial: paused, generate: paused }
    }
    const agentTokenId = await resolveAgent(c)
    if (!agentTokenId) return notYet(c)
    // Vouching is part of setup: until the person has vouched (or after a pause withdrew it), the
    // assistant hands them the one link rather than settling for the small trial.
    if (!c.ownerAccount || !(await deps.verifier.hasPass(agentTokenId, c.ownerAccount)))
      return notYet(c)
    return createTrials({
      platforms: deps.platforms,
      agentTokenId,
      signer: createAgentSigner({
        key: await keyOf(c),
        agentTokenId,
        verifierUrl: deps.webOrigin,
        fetch: deps.fetch,
      }),
      setupLink: async () => setupUrl(c),
      topUp: deps.payments ? (platform, apiKey) => topUp(c, platform, apiKey) : undefined,
      accounts: {
        load: async () => ({ ...c.accounts }),
        save: async (accounts) => {
          c.accounts = { ...accounts }
        },
      },
      fetch: deps.fetch,
    })
  }

  const app = new Hono()

  // A new private connector link. The secret is shown once and only its hash is kept.
  app.post('/v1/connect', async (c) => {
    if (deps.connections.size >= MAX_CONNECTIONS)
      return c.json({ error: 'full', message: 'No more connectors can be made right now.' }, 503)
    const secret = randomHex(24)
    const key = await generateAgentKey()
    const connection: Connection = {
      id: await sha256(secret),
      key: toBase64(await key.exportPrivateKey()),
      setupToken: randomHex(16),
      ownerAccount: null,
      agentTokenId: null,
      accounts: {},
      createdAt: Date.now(),
    }
    deps.connections.set(connection.id, connection)
    return c.json({ url: `${deps.webOrigin}/mcp/${secret}` }, 201)
  })

  const bySetupToken = (token: string) =>
    [...deps.connections.values()].find((c) => c.setupToken === token) ?? null

  const externalKey = async (c: Connection) => ({
    namespace: ED25519_KEY_NAMESPACE,
    keyType: 'ed25519' as const,
    publicKeyHex: (await keyOf(c)).publicKeyHex,
  })

  /** Where setup stands: key registered to the owner, agent registered with it, owner vouched. */
  async function status(c: Connection) {
    const owner = c.ownerAccount
    const registered = owner ? (await registry.keyOwner(await externalKey(c))) === owner : false
    const agentId = registered ? await resolveAgent(c) : null
    const vouched = agentId && owner ? await deps.verifier.hasPass(agentId, owner) : false
    return {
      ownerAccount: owner,
      registered,
      agentId,
      vouched,
      sponsored: Boolean(deps.sponsor),
    }
  }

  const withConnection = (token: string) => bySetupToken(token)
  const notFound = { error: 'not_found', message: 'Unknown setup link.' }

  app.get('/v1/connect/:token', async (c) => {
    const connection = withConnection(c.req.param('token'))
    if (!connection) return c.json(notFound, 404)
    return c.json(await status(connection))
  })

  // The setup page, once the person has connected their wallet. Also returns the classic setup
  // link (the person pays the fees), for wallets that can't take sponsored transactions.
  app.post('/v1/connect/:token/owner', async (c) => {
    const connection = withConnection(c.req.param('token'))
    if (!connection) return c.json(notFound, 404)
    const body = (await c.req.json().catch(() => ({}))) as { ownerAccount?: unknown }
    const owner = typeof body.ownerAccount === 'string' ? body.ownerAccount : ''
    if (!ACCOUNT.test(owner)) return c.json({ error: 'bad_request', message: 'Bad account.' }, 400)
    if (connection.ownerAccount && connection.ownerAccount !== owner && connection.agentTokenId)
      return c.json(
        { error: 'taken', message: 'This assistant is already vouched for by another account.' },
        409,
      )
    connection.ownerAccount = owner
    const link = await newAgentLink({
      key: await keyOf(connection),
      ownerAccount: owner,
      network: deps.network,
      webUrl: deps.webOrigin,
    })
    return c.json({
      ...(await status(connection)),
      link: `${link}&connect=${connection.setupToken}`,
    })
  })

  // One registry transaction for the person to sign, with OneHuman paying the fee: first the key
  // is registered to their account, then the agent is registered with that key linked.
  app.post('/v1/connect/:token/sponsor', async (c) => {
    const connection = withConnection(c.req.param('token'))
    if (!connection) return c.json(notFound, 404)
    const owner = connection.ownerAccount
    if (!deps.sponsor || !owner)
      return c.json({ error: 'unavailable', message: 'Sponsoring is not available.' }, 409)
    if ((connection.sponsored ?? 0) >= MAX_SPONSORED)
      return c.json(
        { error: 'limit', message: 'This setup link has used its sponsored fees.' },
        429,
      )
    const now = await status(connection)
    if (now.agentId) return c.json({ error: 'done', message: 'Already registered.' }, 409)
    const key = await externalKey(connection)
    const contracts = await registry.contracts()
    const call = now.registered
      ? await registry.buildRegisterAgent({ key, sender: owner })
      : await registry.buildRegisterKey({
          key,
          sender: owner,
          signatureHex: await (
            await keyOf(connection)
          ).signBytes(await registry.registrationBytes({ key, ownerAccount: owner })),
        })
    const moduleRef = now.registered ? contracts.agents.moduleRef : contracts.keys.moduleRef
    connection.sponsored = (connection.sponsored ?? 0) + 1
    return c.json({
      step: now.registered ? 'agent' : 'key',
      ...(await deps.sponsor.sponsor(call, owner, moduleRef)),
    })
  })

  // The last step: the owner proves their Concordium ID once, on the approval page.
  app.post('/v1/connect/:token/vouch', async (c) => {
    const connection = withConnection(c.req.param('token'))
    if (!connection) return c.json(notFound, 404)
    const now = await status(connection)
    if (!now.agentId)
      return c.json({ error: 'not_registered', message: 'Register the assistant first.' }, 409)
    const opened = await deps.verifier.openSetupSession(now.agentId)
    return c.json(opened ? { approvalId: opened.id } : { vouched: true })
  })

  app.all('/mcp/:secret', async (c) => {
    const connection = deps.connections.get(await sha256(c.req.param('secret')))
    if (!connection) return c.json({ error: 'not_found' }, 404)
    const trials = await trialsFor(connection)
    // A fresh server per request. createMcpHandler serves the 2026-07-28 protocol, which the Claude
    // app tries first, and falls back to stateless 2025-era serving for older clients.
    const handler = createMcpHandler(() => {
      const server = new McpServer(
        { name: 'OneHuman trials', version: '0.1.0' },
        { instructions: INSTRUCTIONS },
      )
      registerTools(server, {
        platforms: Object.keys(deps.platforms),
        trials,
        setupLink: async () => (connection.agentTokenId ? null : setupUrl(connection)),
        pays: Boolean(deps.payments),
        about: Object.fromEntries(
          Object.keys(deps.platforms).map((name) => [
            name,
            BRANDS[name.toLowerCase()]?.tagline ?? '',
          ]),
        ),
      })
      return server
    })
    return handler.fetch(c.req.raw)
  })

  return app
}
