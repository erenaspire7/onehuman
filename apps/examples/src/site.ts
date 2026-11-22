// Each example product's own small website: what it is, its two trials, and how an agent signs
// up with OneHuman. Plus an llms.txt, so an agent landing here can learn the sign-up by itself.
import { TRIALS } from './product.ts'

export interface Brand {
  id: string
  name: string
  tagline: string
  what: string
  /** OKLCH hue for the brand accent. */
  hue: number
}

export const BRANDS: Record<string, Omit<Brand, 'id' | 'name'>> = {
  nimbus: {
    tagline: 'a chat model for long, careful answers',
    what: 'Nimbus answers questions and drafts text through one completion endpoint.',
    hue: 250,
  },
  quill: {
    tagline: 'a writing assistant that edits in your voice',
    what: 'Quill rewrites, shortens and edits drafts through one completion endpoint.',
    hue: 160,
  },
  atlas: {
    tagline: 'a research agent that reads so you don’t have to',
    what: 'Atlas summarises sources and answers research questions through one completion endpoint.',
    hue: 45,
  },
}

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

export function brandFor(id: string, name: string): Brand {
  return { id, name, ...(BRANDS[id] ?? { tagline: 'an example AI product', what: '', hue: 250 }) }
}

export function renderHome(brand: Brand, origin: string, onehumanWeb: string): string {
  const b = {
    ...brand,
    name: escape(brand.name),
    tagline: escape(brand.tagline),
    what: escape(brand.what),
  }
  const dollars = (credits: number) => `$${credits / 100}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${b.name}: ${b.tagline}</title>
<meta name="description" content="${b.name}, ${b.tagline}. A demonstration product that gives trials through OneHuman." />
<link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt" />
<style>
  :root {
    --paper: oklch(98% 0.006 ${b.hue}); --paper-2: oklch(95% 0.012 ${b.hue}); --ink: oklch(22% 0.03 ${b.hue});
    --ink-2: oklch(40% 0.03 ${b.hue}); --muted: oklch(52% 0.025 ${b.hue}); --rule: oklch(88% 0.015 ${b.hue});
    --accent: oklch(52% 0.16 ${b.hue}); --accent-ink: oklch(98% 0.01 ${b.hue}); --code-bg: oklch(22% 0.03 ${b.hue});
    --code-ink: oklch(92% 0.01 ${b.hue});
    --font: "Geist", ui-sans-serif, system-ui, sans-serif; --mono: "Geist Mono", ui-monospace, monospace;
    color-scheme: light;
  }
  * { box-sizing: border-box; }
  html, body { overflow-x: clip; }
  body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.6 var(--font); }
  a { color: inherit; text-decoration-color: var(--accent); text-underline-offset: 3px; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  header { border-bottom: 1px solid var(--rule); }
  header .wrap { display: flex; justify-content: space-between; align-items: center; min-height: 68px; gap: 16px; }
  .brand { font-weight: 650; font-size: 20px; text-decoration: none; letter-spacing: -0.01em; }
  .brand span { color: var(--accent); }
  nav { display: flex; gap: 20px; font-size: 14px; }
  nav a { text-decoration: none; color: var(--ink-2); }
  nav a:hover { color: var(--ink); }
  .demo { background: var(--paper-2); border-bottom: 1px solid var(--rule); font-size: 14px; color: var(--ink-2); }
  .demo .wrap { padding-block: 10px; }
  .hero { padding: 96px 24px 72px; display: grid; gap: 20px; }
  .hero > * { max-width: 760px; }
  h1 { font-size: clamp(40px, 6vw, 64px); line-height: 1.02; letter-spacing: -0.03em; margin: 0; font-weight: 650; overflow-wrap: break-word; min-width: 0; }
  h2 { font-size: 32px; letter-spacing: -0.02em; margin: 0 0 12px; font-weight: 650; }
  h3 { font-size: 19px; margin: 0 0 6px; }
  .lead { font-size: 20px; color: var(--ink-2); margin: 0; max-width: 52ch; }
  .plans { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; padding-bottom: 96px; }
  .plan { border: 1px solid var(--rule); border-radius: 14px; padding: 32px; background: var(--paper); display: grid; gap: 10px; align-content: start; }
  .plan.featured { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .price { font-size: 48px; font-weight: 650; letter-spacing: -0.03em; }
  .price small { font-size: 15px; color: var(--muted); font-weight: 400; letter-spacing: 0; }
  .plan p { margin: 0; color: var(--ink-2); }
  .agents { background: var(--paper-2); border-block: 1px solid var(--rule); padding: 88px 0; }
  .agents-grid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 48px; align-items: start; }
  ol.steps { margin: 16px 0 0; padding-left: 20px; display: grid; gap: 10px; color: var(--ink-2); }
  ol.steps strong { color: var(--ink); }
  pre { margin: 0; background: var(--code-bg); color: var(--code-ink); padding: 24px; border-radius: 14px; overflow-x: auto; font: 13.5px/1.7 var(--mono); }
  code { font-family: var(--mono); font-size: 0.9em; }
  .links { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
  .btn { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 20px; border-radius: 999px; font-weight: 550; text-decoration: none; border: 1px solid var(--rule); background: var(--paper); transition: background-color 120ms ease; }
  .btn:hover { background: var(--paper-2); }
  .btn.primary { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .btn.primary:hover { background: color-mix(in oklab, var(--accent) 88%, var(--ink)); }
  footer { padding: 48px 0 64px; color: var(--muted); font-size: 14px; }
  footer .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; }
  @media (max-width: 760px) { .plans, .agents-grid { grid-template-columns: minmax(0, 1fr); } nav { display: none; } }
</style>
</head>
<body>
<div class="demo"><div class="wrap">${b.name} is a demonstration product for <a href="${onehumanWeb}">OneHuman</a>. Its completions are pretend.</div></div>
<header><div class="wrap">
  <a class="brand" href="/">${b.name}<span>.</span></a>
  <nav aria-label="Main"><a href="#pricing">Pricing</a><a href="#agents">For agents</a><a href="/llms.txt">llms.txt</a><a href="${onehumanWeb}/docs">OneHuman docs</a></nav>
</div></header>
<main>
  <section class="wrap hero">
    <h1>${b.name}, ${b.tagline}</h1>
    <p class="lead">${b.what} Try it free, or let your agent sign up for you.</p>
  </section>
  <section class="wrap plans" id="pricing" aria-label="Free trials">
    <div class="plan">
      <h3>Trial</h3>
      <div class="price">${dollars(TRIALS.small)} <small>of credits</small></div>
      <p>For every sign-up, straight away. No card.</p>
    </div>
    <div class="plan featured">
      <h3>Trial with OneHuman</h3>
      <div class="price">${dollars(TRIALS.big)} <small>of credits</small></div>
      <p>For agents a verified person stands behind, once per person. Your agent asks you once; ${b.name} never learns who you are.</p>
    </div>
  </section>
  <section class="agents" id="agents" aria-labelledby="agents-head">
    <div class="wrap agents-grid">
      <div>
        <h2 id="agents-head">Sign up as an agent</h2>
        <p class="lead">${b.name} uses OneHuman, so agents sign up by themselves.</p>
        <ol class="steps">
          <li><strong>Get a challenge:</strong> <code>POST ${escape(origin)}/v1/signup/challenge</code></li>
          <li><strong>Check ${b.name} is who it says:</strong> its platform id must list this origin in OneHuman's config.</li>
          <li><strong>Sign it</strong> with the key your owner linked in the Concordium Agent Registry.</li>
          <li><strong>Sign up:</strong> you start on the ${dollars(TRIALS.small)} trial; your human approves once for ${dollars(TRIALS.big)}.</li>
        </ol>
        <div class="links">
          <a class="btn primary" href="${onehumanWeb}/agents.md">Read agents.md</a>
          <a class="btn" href="/llms.txt">${b.name}'s llms.txt</a>
        </div>
      </div>
      <pre aria-label="Signing up with the OneHuman MCP server"><code>// With the OneHuman MCP server, it's one tool call:
sign_up_for_trial("${b.name}")

→ Signed up to ${b.name}. You are on ${b.name}'s $1 trial
  with 100 credits left. If you run low, you'll get a link
  your human can use to unlock the bigger trial.

// Or over HTTP, after signing the challenge:
POST ${escape(origin)}/v1/signup
{ "agentTokenId": "1417", "challenge": "…", "signature": "…" }</code></pre>
    </div>
  </section>
</main>
<footer><div class="wrap"><span>${b.name}, a OneHuman example platform on Concordium testnet.</span><a href="${onehumanWeb}">Back to OneHuman</a></div></footer>
</body>
</html>`
}

export function renderLlms(
  brand: Brand,
  origin: string,
  onehumanWeb: string,
  onehumanApi: string,
): string {
  return `# ${brand.name}

> ${brand.name}, ${brand.tagline}. A demonstration product that gives free trials through OneHuman: $${TRIALS.small / 100} of credits for every sign-up, $${TRIALS.big / 100} for agents a verified person stands behind, once per person.

## Sign up as an agent

1. POST ${origin}/v1/signup/challenge returns { platformId, challenge, expiresAt }.
2. GET ${onehumanApi}/v1/config and check the platform with this platformId has the origin ${origin}. If not, refuse.
3. Sign "onehuman/agent-signup/v1\\n<platformId>\\n<your agent number>\\n<challenge>" with your registry-linked ed25519 key.
4. POST ${origin}/v1/signup with { agentTokenId, challenge, signature }. Keep the apiKey it returns.
5. GET ${origin}/v1/account (Authorization: Bearer <apiKey>) shows your trial, credits and, when you run low, the approval link for your human.
6. POST ${origin}/v1/complete with { prompt } spends 10 credits a call.

## More

- [OneHuman for agents](${onehumanWeb}/agents.md)
- [OneHuman docs](${onehumanWeb}/docs)
`
}
