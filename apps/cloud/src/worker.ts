// The main Worker: serves the website from static assets, and passes API, connector and demo
// platform requests (which arrive from the proxy Workers in proxy.ts) to the World object.
import { isApiPath, type Env } from './env.ts'

export { World } from './world.ts'

export default {
  async fetch(request, env) {
    let url = new URL(request.url)
    // On a custom domain, the old workers.dev addresses keep working: pages redirect to the
    // custom domain, and API and connector calls are answered as if sent there, so connectors
    // added with the old link keep working.
    const web = new URL(env.WEB_ORIGIN)
    if (url.hostname.endsWith('.workers.dev') && !web.hostname.endsWith('.workers.dev')) {
      const name = url.hostname.split('.')[0]
      const domain = web.hostname.slice(web.hostname.indexOf('.') + 1)
      const moved = new URL(`https://${name}.${domain}${url.pathname}${url.search}`)
      if (!isApiPath(url.pathname) && (request.method === 'GET' || request.method === 'HEAD'))
        return Response.redirect(moved.href, 301)
      request = new Request(moved, request)
      url = moved
    }
    if (url.origin === web.origin && !isApiPath(url.pathname)) return env.ASSETS.fetch(request)
    return env.WORLD.get(env.WORLD.idFromName('world')).fetch(request)
  },
} satisfies ExportedHandler<Env>
