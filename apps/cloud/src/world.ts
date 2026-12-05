// Everything with state lives in one Durable Object: the verifier, the three demo platforms, the
// dashboard and the hosted connectors. One instance keeps every request consistent, which is all
// a demo needs, and lets the apps call each other in-process instead of over the network.
// State is saved after each request, so it survives the object being evicted.
import { DurableObject } from 'cloudflare:workers'
import type { NetworkName } from '@onehuman/chain'
import { createDashboardApp } from '@onehuman/examples/dashboard'
import { createProductApp } from '@onehuman/examples/http'
import { createProduct, type Product, type ProductSnapshot } from '@onehuman/examples/product'
import { buildVerifier } from '@onehuman/verifier/build'
import { readConfig } from '@onehuman/verifier/config'
import { createMemoryStore, type StoreSnapshot } from '@onehuman/verifier/store'
import { createOneHumanClient } from '@onehuman/sdk'
import dashboardPage from '../../examples/public/dashboard.html'
import { buildAccountSigner } from '@concordium/web-sdk'
import { createAnswerer, type Usage } from './ai.ts'
import { createFacilitator, creditsPaywall, payingFetch, TOP_UP } from './payments.ts'
import { createConnector, type Connection } from './connector.ts'
import { createOwnerApp } from './owner.ts'
import { demoPlatforms, type Env } from './env.ts'

type App = { fetch: (request: Request) => Response | Promise<Response> }

/** How often the dashboard may check pending approvals (it polls about every second). */
const REFRESH_EVERY_MS = 2000

export class World extends DurableObject<Env> {
  private ready: Promise<{
    route: (origin: string, path: string) => App | null
    useUp: (agentTokenId: string, platform: string) => unknown
  }>
  private save: () => Promise<void> = async () => {}

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.ready = this.build()
    void ctx.blockConcurrencyWhile(async () => {
      await this.ready
    })
  }

  private async build() {
    const env = this.env
    const storage = this.ctx.storage
    const web = env.WEB_ORIGIN.replace(/\/$/, '')
    const demo = env.DEMO_ORIGIN.replace(/\/$/, '')
    const platforms = demoPlatforms(env)

    const apps = new Map<string, App>()
    // Calls to our own origins stay inside this object; anything else goes out to the network.
    const localFetch: typeof fetch = async (input, init) => {
      const request = new Request(input, init)
      const app = route(new URL(request.url).origin, new URL(request.url).pathname)
      return app ? app.fetch(request) : fetch(request)
    }

    // ---- The verifier ----
    const store = createMemoryStore()
    const saved = await storage.get<StoreSnapshot>('verifier')
    if (saved) store.load(saved)
    const built = await buildVerifier(readConfig(env as unknown as Record<string, string>), store)
    const verifier = built.app

    // ---- Payments: x402 top-ups, settled by OneHuman's facilitator (the anchor account) ----
    const grpc = built.chain.grpc
    const anchor =
      env.ANCHOR_ACCOUNT && env.ANCHOR_SIGN_KEY
        ? { account: env.ANCHOR_ACCOUNT, signer: buildAccountSigner(env.ANCHOR_SIGN_KEY) }
        : null
    const facilitator = anchor ? createFacilitator(grpc, anchor) : null
    // The demo platforms are paid into the anchor account; the budget account pays them.
    const topUps =
      facilitator && anchor
        ? {
            credits: TOP_UP.credits,
            paywall: creditsPaywall(facilitator, anchor.account),
            transactionOf: (c: { get: (k: never) => unknown }) =>
              (c.get('payment' as never) as { transaction: string }).transaction,
          }
        : undefined

    // ---- The demo platforms ----
    const usage: Usage = (await storage.get<Usage>('ai-usage')) ?? { day: '', calls: 0 }
    const answerFor = createAnswerer(env.AI, usage)
    const products: Product[] = []
    for (const p of platforms) {
      const product = createProduct({
        id: p.id,
        name: p.name,
        onehuman: createOneHumanClient({
          baseUrl: web,
          apiKey: p.apiKey,
          platformId: p.id,
          fetch: localFetch,
        }),
        // AI_ANSWERS=off (in .dev.vars) keeps local farming runs off the Workers AI allowance.
        answer: env.AI_ANSWERS === 'off' ? undefined : answerFor(p.id),
      })
      const snapshot = await storage.get<ProductSnapshot>(`product:${p.id}`)
      if (snapshot) product.load(snapshot)
      products.push(product)
      apps.set(
        p.origin,
        createProductApp(
          product,
          { origin: p.origin, onehumanWeb: web, onehumanApi: web },
          topUps as never,
        ),
      )
    }

    let lastRefresh = 0
    apps.set(
      demo,
      createDashboardApp(products, {
        page: () => dashboardPage,
        webUrl: web,
        beforeUpdate: async () => {
          if (Date.now() - lastRefresh < REFRESH_EVERY_MS) return
          lastRefresh = Date.now()
          await Promise.all(products.map((p) => p.refreshPending().catch(() => {})))
        },
      }),
    )

    // ---- The hosted connectors ----
    const connections = new Map<string, Connection>(
      (await storage.get<Connection[]>('connections'))?.map((c) => [c.id, c]) ?? [],
    )
    const connector = createConnector({
      connections,
      webOrigin: web,
      network: (env.NETWORK ?? 'testnet') as NetworkName,
      platforms: Object.fromEntries(platforms.map((p) => [p.name, p.origin])),
      fetch: localFetch,
      verifier: built.verifier,
      sponsor: built.chain.sponsor,
      payments:
        env.BUDGET_ACCOUNT && env.BUDGET_SIGN_KEY
          ? {
              pay: payingFetch(localFetch, grpc, {
                account: env.BUDGET_ACCOUNT,
                signer: buildAccountSigner(env.BUDGET_SIGN_KEY),
              }),
              priceMicro: Number(TOP_UP.microCcd),
              credits: TOP_UP.credits,
            }
          : undefined,
    })

    const owner = createOwnerApp({
      registry: built.chain.registry,
      grpc: built.chain.grpc,
      verifier: built.verifier,
      connections,
      webOrigin: web,
      platforms: Object.fromEntries(platforms.map((p) => [p.name, p.origin])),
      fetch: localFetch,
      budgetAccount: env.BUDGET_ACCOUNT,
    })

    function route(origin: string, path: string): App | null {
      if (origin === web) {
        if (path.startsWith('/v1/owner/')) return owner
        return path === '/mcp' || path.startsWith('/mcp/') || path.startsWith('/v1/connect')
          ? connector
          : verifier
      }
      return apps.get(origin) ?? null
    }

    // Writes only what changed since the last save.
    const written = new Map<string, string>()
    const put = async (key: string, value: unknown) => {
      const json = JSON.stringify(value)
      if (written.get(key) === json) return
      await storage.put(key, value)
      written.set(key, json)
    }
    this.save = async () => {
      await put('verifier', store.snapshot())
      for (const product of products) await put(`product:${product.id}`, product.snapshot())
      await put('connections', [...connections.values()])
      await put('ai-usage', usage)
    }
    await this.save()

    /** Uses up an assistant's trial on one platform, so filming can skip to the top-up. */
    const useUp = (agentTokenId: string, platform: string) => {
      const product = products.find((p) => p.id === platform.toLowerCase())
      const apiKey = [...connections.values()].find((c) => c.agentTokenId === agentTokenId)
        ?.accounts[product?.name ?? '']
      return product && apiKey ? product.useUp(apiKey) : null
    }

    return { route, useUp }
  }

  private async isAdmin(request: Request) {
    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
    const digest = async (s: string) =>
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
    const [a, b] = await Promise.all([digest(token), digest(this.env.ADMIN_KEY)])
    return token !== '' && a.every((byte, i) => byte === b[i])
  }

  /** Admin, for filming: POST /v1/admin/use-up?agent=1419&platform=nimbus. */
  private async useUp(request: Request): Promise<Response> {
    if (!(await this.isAdmin(request)))
      return Response.json({ error: 'unauthorized' }, { status: 401 })
    const params = new URL(request.url).searchParams
    const { useUp } = await this.ready
    const view = useUp(params.get('agent') ?? '', params.get('platform') ?? '')
    await this.save()
    return view ? Response.json(view) : Response.json({ error: 'not_found' }, { status: 404 })
  }

  /**
   * Wipes the demo for a clean take: platforms, sessions, passes and AI usage. Connector links are
   * kept (so an assistant needn't be re-added) but lose their trial accounts and budgets, unless
   * ?connections=clear removes them too.
   */
  private async reset(request: Request): Promise<Response> {
    if (!(await this.isAdmin(request)))
      return Response.json({ error: 'unauthorized' }, { status: 401 })
    const storage = this.ctx.storage
    const keep = new URL(request.url).searchParams.get('connections') !== 'clear'
    const connections = keep ? ((await storage.get<Connection[]>('connections')) ?? []) : []
    await storage.deleteAll()
    if (keep) {
      for (const c of connections) {
        c.accounts = {}
        delete c.budget
        delete c.paused
      }
      await storage.put('connections', connections)
    }
    this.ready = this.build()
    await this.ready
    return Response.json({ reset: true, connectionsKept: connections.length })
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/v1/admin/reset' && request.method === 'POST') return this.reset(request)
    if (url.pathname === '/v1/admin/use-up' && request.method === 'POST') return this.useUp(request)
    const { route } = await this.ready
    const app = route(url.origin, url.pathname)
    if (!app) return new Response('Not found', { status: 404 })
    let response: Response
    try {
      response = await app.fetch(request)
    } finally {
      await this.save()
    }
    // A streamed response (an MCP tool call answering over SSE) can still be changing state after
    // it starts, so save again once the stream has finished.
    if (!response.body) return response
    const { readable, writable } = new TransformStream()
    void response.body
      .pipeTo(writable)
      .catch(() => {})
      .finally(() => this.save())
    return new Response(readable, response)
  }
}
