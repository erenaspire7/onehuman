// The live demo dashboard: totals across the example products and a feed of what just happened.
import { Hono } from 'hono'
import type { Product } from './product.ts'

export interface DashboardOptions {
  /** The page's HTML. A function, so local dev can re-read the file on each refresh. */
  page: () => string
  /** The OneHuman website, for the page's links. */
  webUrl: string
  /** Runs before each update the page polls for, such as checking pending approvals. */
  beforeUpdate?: () => Promise<void>
}

export function createDashboardApp(products: Product[], options: DashboardOptions) {
  const app = new Hono()
  const web = options.webUrl.replace(/\/$/, '')
  app.get('/', (c) => c.html(options.page().replaceAll('http://localhost:5173', web)))
  app.get('/api/live', async (c) => {
    await options.beforeUpdate?.()
    const since = Number(c.req.query('since') ?? 0)
    const platforms = products.map((p) => p.stats())
    const events = products
      .flatMap((p) => p.events(since).map((e) => ({ ...e, platform: p.name })))
      .sort((a, b) => a.at - b.at)
      .slice(-60)
    return c.json({ platforms, events, now: Date.now() })
  })
  return app
}
