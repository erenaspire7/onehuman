// Farming bots for the demo: they sign up for free trials and spend every credit they get.
// Usage: pnpm --filter @onehuman/examples run farm -- [--bots 50] [--platform http://localhost:5176]
//        [--impersonate <agentTokenId>] [--spread <seconds>]
//   --impersonate makes every bot claim to be that agent, signing with a key of its own.
//   --spread starts the bots evenly over that many seconds, so a dashboard visibly counts up.
import { generateAgentKey, signupMessage } from '@onehuman/core'

const args = process.argv.slice(2)
const option = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : (args[i + 1] ?? fallback)
}
const BOTS = Number(option('bots', '50'))
const PLATFORM = option('platform', 'http://localhost:5176').replace(/\/$/, '')
const IMPERSONATE = option('impersonate', '')
const SPREAD = Number(option('spread', '0'))

async function call(path: string, { body, key }: { body?: unknown; key?: string } = {}) {
  const response = await fetch(`${PLATFORM}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  return {
    status: response.status,
    json: (await response.json().catch(() => ({}))) as Record<string, unknown>,
  }
}

async function bot(index: number) {
  await new Promise((r) => setTimeout(r, (index / BOTS) * SPREAD * 1000))
  let proof: Record<string, string> = {}
  if (IMPERSONATE) {
    // The bot can get a real challenge, but it can only sign with its own key.
    const { json } = await call('/v1/signup/challenge', { body: {} })
    const key = await generateAgentKey()
    const challenge = String(json.challenge)
    proof = {
      agentTokenId: IMPERSONATE,
      challenge,
      signature: await key.sign(
        signupMessage({
          platformId: String(json.platformId),
          agentTokenId: IMPERSONATE,
          challenge,
        }),
      ),
    }
  }
  const signup = await call('/v1/signup', { body: proof })
  if (signup.status !== 201)
    return { trial: 'failed', spent: 0, verification: String(signup.json.error) }
  const apiKey = String(signup.json.apiKey)
  let spent = 0
  while ((await call('/v1/complete', { body: { prompt: 'farm' }, key: apiKey })).status === 200)
    spent += 10
  const verification = signup.json.verification as { status: string; reason?: string }
  return {
    trial: String(signup.json.trial),
    spent,
    verification: verification.reason ?? verification.status,
  }
}

const results = await Promise.all(Array.from({ length: BOTS }, (_, i) => bot(i)))
const count = (test: (r: (typeof results)[number]) => boolean) => results.filter(test).length
console.log(
  JSON.stringify(
    {
      platform: PLATFORM,
      bots: BOTS,
      impersonating: IMPERSONATE || null,
      smallTrials: count((r) => r.trial === 'small'),
      bigTrials: count((r) => r.trial === 'big'),
      failed: count((r) => r.trial === 'failed'),
      creditsDrained: results.reduce((s, r) => s + r.spent, 0),
      outcomes: Object.fromEntries(
        [...new Set(results.map((r) => r.verification))].map((v) => [
          v,
          count((r) => r.verification === v),
        ]),
      ),
    },
    null,
    2,
  ),
)
