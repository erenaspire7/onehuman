// Runs Nimbus, Quill and Atlas on their own ports (as separate companies would), plus the live
// dashboard. Reads the same PLATFORMS setting as the verifier: id|name|origin|apiKey.
import { serve } from '@hono/node-server'
import { readFileSync } from 'node:fs'
import { createOneHumanClient } from '@onehuman/sdk'
import { createDashboardApp } from './dashboard.ts'
import { createProductApp } from './http.ts'
import { createProduct, type Product } from './product.ts'

const ONEHUMAN_URL = process.env.ONEHUMAN_URL ?? 'http://localhost:8787'
const WEB_URL = (process.env.WEB_ORIGIN ?? 'http://localhost:5173').replace(/\/$/, '')
const DASHBOARD_PORT = Number(process.env.DASHBOARD_PORT ?? 5179)

const entries = (process.env.PLATFORMS ?? '').split(',').filter(Boolean)
if (entries.length === 0) {
  console.error('PLATFORMS is not set. Run "pnpm --filter @onehuman/verifier run env:init" first.')
  process.exit(1)
}

const products: Product[] = []
for (const entry of entries) {
  const [id, name, origin, apiKey] = entry.split('|').map((s) => s.trim())
  if (!id || !name || !origin || !apiKey) throw new Error(`Bad PLATFORMS entry "${entry}"`)
  const url = new URL(origin)
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') continue
  const product = createProduct({
    id,
    name,
    onehuman: createOneHumanClient({ baseUrl: ONEHUMAN_URL, apiKey, platformId: id }),
  })
  products.push(product)
  serve(
    {
      fetch: createProductApp(product, {
        origin: url.origin,
        onehumanWeb: WEB_URL,
        onehumanApi: ONEHUMAN_URL,
      }).fetch,
      port: Number(url.port),
    },
    () => console.log(`${name} on ${url.origin}`),
  )
}

// A real platform might check on the next request; here the dashboard should change the moment
// the owner approves, so pending approvals are checked every two seconds.
setInterval(() => {
  for (const product of products) product.refreshPending().catch(() => {})
}, 2000).unref()

const PAGE = new URL('../public/dashboard.html', import.meta.url)
const dashboard = createDashboardApp(products, {
  // Read per request in dev, so edits to the page show on refresh.
  page: () => readFileSync(PAGE, 'utf8'),
  webUrl: WEB_URL,
})
serve({ fetch: dashboard.fetch, port: DASHBOARD_PORT }, () =>
  console.log(`Dashboard on http://localhost:${DASHBOARD_PORT} (OneHuman at ${ONEHUMAN_URL})`),
)
