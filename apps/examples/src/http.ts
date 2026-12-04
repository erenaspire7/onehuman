// One product's public API: what agents and bots call.
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { cors } from 'hono/cors'
import { ProductError, type AgentProof, type Product } from './product.ts'
import { brandFor, renderHome, renderLlms } from './site.ts'

const STATUS = {
  unauthorized: 401,
  out_of_credits: 402,
  not_an_agent: 400,
  nothing_to_renew: 409,
  unavailable: 503,
} as const

function apiKey(c: Context): string {
  const header = c.req.header('Authorization') ?? ''
  if (!header.startsWith('Bearer ')) throw new ProductError('unauthorized')
  return header.slice(7).trim()
}

function proofFrom(body: Record<string, unknown>): AgentProof | undefined {
  const { agentTokenId, challenge, signature } = body
  if (agentTokenId === undefined) return undefined
  return {
    agentTokenId: String(agentTokenId),
    challenge: String(challenge ?? ''),
    signature: String(signature ?? ''),
  }
}

export interface SiteLinks {
  /** This product's own origin, such as http://localhost:5176. */
  origin: string
  /** The OneHuman website and API, for the links agents follow. */
  onehumanWeb: string
  onehumanApi: string
}

/** Credits a top-up buys, and the paywall that takes the payment for them (x402). */
export interface TopUps {
  credits: number
  paywall: MiddlewareHandler
  /** The settled payment's transaction hash, which the paywall leaves on the context. */
  transactionOf: (c: Context) => string
}

export function createProductApp(product: Product, links?: SiteLinks, topUps?: TopUps) {
  const app = new Hono()
  app.use('*', cors())
  app.onError((error, c) => {
    if (error instanceof ProductError) return c.json({ error: error.code }, STATUS[error.code])
    console.error(error)
    return c.json({ error: 'internal' }, 500)
  })
  const json = async (c: Context) =>
    ((await c.req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>

  const brand = brandFor(product.id, product.name)
  app.get('/', (c) =>
    links
      ? c.html(renderHome(brand, links.origin, links.onehumanWeb))
      : c.json({ product: product.name, signup: 'POST /v1/signup' }),
  )
  app.get('/llms.txt', (c) =>
    links
      ? c.text(renderLlms(brand, links.origin, links.onehumanWeb, links.onehumanApi))
      : c.notFound(),
  )
  app.post('/v1/signup/challenge', async (c) => c.json(await product.challenge()))
  app.post('/v1/signup', async (c) => c.json(await product.signUp(proofFrom(await json(c))), 201))
  app.get('/v1/account', async (c) => c.json(await product.account(apiKey(c))))
  app.post('/v1/account/verification', async (c) => {
    const proof = proofFrom(await json(c))
    if (!proof) throw new ProductError('not_an_agent')
    return c.json(await product.renewVerification(apiKey(c), proof))
  })
  app.post('/v1/complete', async (c) => {
    const { prompt } = await json(c)
    return c.json(await product.complete(apiKey(c), String(prompt ?? '')))
  })
  if (topUps) {
    // The API key is checked before payment, so nobody pays for an account that doesn't exist.
    app.post(
      '/v1/credits',
      async (c, next) => {
        await product.account(apiKey(c))
        return next()
      },
      topUps.paywall,
      (c) => c.json(product.addCredits(apiKey(c), topUps.credits, topUps.transactionOf(c))),
    )
  }
  app.get('/v1/stats', (c) => c.json(product.stats()))
  app.get('/v1/events', (c) => c.json(product.events(Number(c.req.query('since') ?? 0))))
  return app
}
