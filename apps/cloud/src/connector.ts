// The hosted connector: OneHuman's tools for assistants that can only reach servers on the web,
// such as ChatGPT and the Claude app. Each person gets a private connector link. Behind it,
// OneHuman holds a key for their agent, so they never handle one, and they vouch for the agent
// once in their Concordium Wallet.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { newAgentLink } from '@onehuman/agent-mcp/identity'
import { registerTools } from '@onehuman/agent-mcp/tools'
import { createTrials, type Trials } from '@onehuman/agent-mcp/trials'
import { createRegistryClient, type NetworkName } from '@onehuman/chain/registry'
import { generateAgentKey, importAgentKey, toHex, utf8, type AgentKey } from '@onehuman/core'
import { createAgentSigner } from '@onehuman/sdk'
import { Hono } from 'hono'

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
  createdAt: number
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
}

const MAX_CONNECTIONS = 5000
const ACCOUNT = /^[1-9A-HJ-NP-Za-km-z]{40,60}$/

const randomHex = (bytes: number) => toHex(crypto.getRandomValues(new Uint8Array(bytes)))
const sha256 = async (text: string) =>
  toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(text))))
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

const INSTRUCTIONS =
  'OneHuman gets you free trials on AI platforms for the person you are helping. Platforms give a small ' +
  'trial to anyone and a bigger one when a real, accountable person vouches for you. The person vouches ' +
  'once, in their Concordium Wallet, and every platform that uses OneHuman then trusts you without asking ' +
  'again. When a tool returns a link for the person, pass it on to them as is and explain it in a sentence.'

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
    'It takes two approvals in their Concordium Wallet. Once they are done, try again.'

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

  async function trialsFor(c: Connection): Promise<Trials> {
    const agentTokenId = await resolveAgent(c)
    if (!agentTokenId) return notYet(c)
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

  // The setup page, once the person has connected their wallet: the agent's key signs a message
  // naming their account, which the registry requires before the key can be registered to it.
  app.post('/v1/connect/:token/owner', async (c) => {
    const connection = bySetupToken(c.req.param('token'))
    if (!connection) return c.json({ error: 'not_found', message: 'Unknown setup link.' }, 404)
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
    return c.json({ link: `${link}&connect=${connection.setupToken}` })
  })

  app.all('/mcp/:secret', async (c) => {
    const connection = deps.connections.get(await sha256(c.req.param('secret')))
    if (!connection) return c.json({ error: 'not_found' }, 404)
    const server = new McpServer(
      { name: 'OneHuman trials', version: '0.1.0' },
      { instructions: INSTRUCTIONS },
    )
    const trials = await trialsFor(connection)
    registerTools(server, {
      platforms: Object.keys(deps.platforms),
      trials,
      setupLink: async () => (connection.agentTokenId ? null : setupUrl(connection)),
    })
    // Stateless: every request stands alone, which suits tools that each do one thing.
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true })
    await server.connect(transport)
    return transport.handleRequest(c.req.raw)
  })

  return app
}
