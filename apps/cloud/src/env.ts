// The Worker's settings. Secrets (wrangler secret put) and vars (wrangler.jsonc) arrive together.
export interface Env {
  WORLD: DurableObjectNamespace
  ASSETS: Fetcher
  AI: Ai
  /** "off" gives the demo platforms placeholder answers instead of Workers AI. */
  AI_ANSWERS?: string
  /** This Worker's own origin: the site, the API and the connector. */
  WEB_ORIGIN: string
  /** The live demo dashboard's origin. */
  DEMO_ORIGIN: string
  NETWORK?: string
  IDENTITY_PROVIDERS?: string
  /** id|name|origin|apiKey, comma-separated, as for the verifier. Secret: it holds API keys. */
  PLATFORMS: string
  MASTER_SECRET: string
  ADMIN_KEY: string
  ANCHOR_ACCOUNT?: string
  ANCHOR_SIGN_KEY?: string
  /** OneHuman's budget account: holds people's deposits and pays platforms for their assistants. */
  BUDGET_ACCOUNT?: string
  BUDGET_SIGN_KEY?: string
}

export interface DemoPlatform {
  id: string
  name: string
  origin: string
  apiKey: string
}

export function demoPlatforms(env: Pick<Env, 'PLATFORMS'>): DemoPlatform[] {
  return env.PLATFORMS.split(',')
    .filter(Boolean)
    .map((entry) => {
      const [id, name, origin, apiKey] = entry.split('|').map((s) => s.trim())
      if (!id || !name || !origin || !apiKey) throw new Error(`Bad PLATFORMS entry "${entry}"`)
      return { id, name, origin: new URL(origin).origin, apiKey }
    })
}

/** Paths on the main origin that the Worker answers; everything else is the website. */
export const isApiPath = (path: string) =>
  path === '/health' || path.startsWith('/v1/') || path === '/mcp' || path.startsWith('/mcp/')
