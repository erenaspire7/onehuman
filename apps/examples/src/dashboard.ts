// The live demo dashboard: totals across the example products and a feed of what just happened.
import { Hono } from 'hono'
import { readFileSync } from 'node:fs'
import type { Product } from './product.ts'

const PAGE = new URL('../public/dashboard.html', import.meta.url)

export function createDashboardApp(products: Product[]) {
  const app = new Hono()
  // Read per request in dev, so edits to the page show on refresh.
  app.get('/', (c) => c.html(readFileSync(PAGE, 'utf8')))
  app.get('/api/live', (c) => {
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
