// Gives each demo platform (and the dashboard) its own origin, as separate companies would have,
// while the platform itself runs inside the main Worker. The request keeps its URL, so the main
// Worker can tell which platform it is for.
interface ProxyEnv {
  MAIN: Fetcher
}

export default {
  fetch: (request, env) => env.MAIN.fetch(request),
} satisfies ExportedHandler<ProxyEnv>
