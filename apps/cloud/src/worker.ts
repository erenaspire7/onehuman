// The main Worker: serves the website from static assets, and passes API, connector and demo
// platform requests (which arrive from the proxy Workers in proxy.ts) to the World object.
import { isApiPath, type Env } from './env.ts'

export { World } from './world.ts'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.origin === env.WEB_ORIGIN.replace(/\/$/, '') && !isApiPath(url.pathname))
      return env.ASSETS.fetch(request)
    return env.WORLD.get(env.WORLD.idFromName('world')).fetch(request)
  },
} satisfies ExportedHandler<Env>
