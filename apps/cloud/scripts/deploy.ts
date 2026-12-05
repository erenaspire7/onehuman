// Deploys OneHuman to the logged-in Cloudflare account (run `npx wrangler login` first):
// the main Worker with the site, then one proxy Worker per demo platform and the dashboard.
// Every origin is on the account's workers.dev subdomain, which this script looks up. Set
// ONEHUMAN_DOMAIN (a Cloudflare zone on the same account, e.g. example.com) to serve them on
// custom domains instead: onehuman.example.com, onehuman-demo.example.com and so on. The
// workers.dev URLs stay up and redirect pages to the custom domains.
//
// Secrets: a new MASTER_SECRET, ADMIN_KEY and platform API keys are made on the first run and kept
// in .cloud-secrets.json (gitignored), so later deploys keep the same codes and keys. The anchor
// account comes from apps/verifier/.env, as for local runs.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const here = new URL('..', import.meta.url).pathname
const web = join(here, '../web')
const run = (cmd: string, args: string[], opts: Parameters<typeof execFileSync>[2] = {}) =>
  execFileSync(cmd, args, {
    cwd: here,
    stdio: ['inherit', 'pipe', 'inherit'],
    ...opts,
  })?.toString() ?? ''
const wrangler = (...args: string[]) => run('npx', ['wrangler', ...args])

// ---- Where everything will live ----
const auth = JSON.parse(wrangler('auth', 'token', '--json'))
const token = auth.token ?? auth.apiToken ?? auth.value
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Cloudflare API results
const api = async (path: string): Promise<any> => {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const json = (await response.json()) as { success: boolean; errors: unknown; result: unknown }
  if (!json.success) throw new Error(`${path}: ${JSON.stringify(json.errors)}`)
  return json.result
}
const accounts = await api('/accounts')
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? accounts[0]?.id
if (!account) throw new Error('No Cloudflare account found. Run `npx wrangler login`.')
const { subdomain } = await api(`/accounts/${account}/workers/subdomain`)
if (!subdomain) throw new Error('Pick a workers.dev subdomain in the Cloudflare dashboard first.')

const DOMAIN = process.env.ONEHUMAN_DOMAIN ?? 'erenaspire7.dev'
const host = (name: string) => (DOMAIN ? `${name}.${DOMAIN}` : `${name}.${subdomain}.workers.dev`)
const origin = (name: string) => `https://${host(name)}`
const domainFlag = (name: string) => (DOMAIN ? ['--domain', host(name)] : [])
const WEB = origin('onehuman')
const DEMO = origin('onehuman-demo')
const PLATFORMS = [
  { id: 'nimbus', name: 'Nimbus', port: 5176 },
  { id: 'quill', name: 'Quill', port: 5177 },
  { id: 'atlas', name: 'Atlas', port: 5178 },
].map((p) => ({ ...p, origin: origin(`onehuman-${p.id}`) }))
console.log(`Deploying to ${WEB}`)

// ---- Secrets ----
const secretsFile = join(here, '.cloud-secrets.json')
const kept = existsSync(secretsFile) ? JSON.parse(readFileSync(secretsFile, 'utf8')) : {}
const hex = (n: number) => randomBytes(n).toString('hex')
kept.MASTER_SECRET ??= hex(32)
kept.ADMIN_KEY ??= hex(24)
kept.platformKeys ??= {}
for (const p of PLATFORMS) kept.platformKeys[p.id] ??= `sk_${p.id}_${hex(16)}`
writeFileSync(secretsFile, JSON.stringify(kept, null, 2), { mode: 0o600 })

const verifierEnv = Object.fromEntries(
  readFileSync(join(here, '../verifier/.env'), 'utf8')
    .split('\n')
    .filter((line) => line.includes('=') && !line.startsWith('#'))
    .map((line) => [
      line.slice(0, line.indexOf('=')).trim(),
      line.slice(line.indexOf('=') + 1).trim(),
    ]),
)
mkdirSync(join(here, '.wrangler'), { recursive: true })
const upload = join(here, '.wrangler/secrets.json')
writeFileSync(
  upload,
  JSON.stringify({
    MASTER_SECRET: kept.MASTER_SECRET,
    ADMIN_KEY: kept.ADMIN_KEY,
    PLATFORMS: PLATFORMS.map(
      (p) => `${p.id}|${p.name}|${p.origin}|${kept.platformKeys[p.id]}`,
    ).join(','),
    ANCHOR_ACCOUNT: verifierEnv.ANCHOR_ACCOUNT ?? '',
    ANCHOR_SIGN_KEY: verifierEnv.ANCHOR_SIGN_KEY ?? '',
    // OneHuman's budget account for x402 top-ups; payments stay off without it.
    BUDGET_ACCOUNT: verifierEnv.BUDGET_ACCOUNT ?? '',
    BUDGET_SIGN_KEY: verifierEnv.BUDGET_SIGN_KEY ?? '',
  }),
  { mode: 0o600 },
)

// ---- The site, pointed at the deployed origins ----
run('npx', ['vite', 'build'], {
  cwd: web,
  env: { ...process.env, VITE_ONEHUMAN_URL: WEB, VITE_DEMO_URL: DEMO },
  stdio: 'inherit',
})
// Docs, agents.md and llms.txt name the local origins; swap in the deployed ones.
const rewrites: [string, string][] = [
  ['http://localhost:5173', WEB],
  ['http://localhost:8787', WEB],
  ['http://localhost:5179', DEMO],
  ...PLATFORMS.map((p): [string, string] => [`http://localhost:${p.port}`, p.origin]),
]
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) =>
    statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)],
  )
for (const file of walk(join(web, 'dist')).filter((f) => /\.(js|html|md|txt)$/.test(f))) {
  const text = readFileSync(file, 'utf8')
  const next = rewrites.reduce((t, [from, to]) => t.replaceAll(from, to), text)
  if (next !== text) writeFileSync(file, next)
}

// ---- Workers ----
run('npx', ['tsx', 'scripts/copy-wasm.ts'], { stdio: 'inherit' })
try {
  run(
    'npx',
    [
      'wrangler',
      'deploy',
      '--var',
      `WEB_ORIGIN:${WEB}`,
      '--var',
      `DEMO_ORIGIN:${DEMO}`,
      '--secrets-file',
      upload,
      ...domainFlag('onehuman'),
    ],
    { stdio: 'inherit' },
  )
} finally {
  writeFileSync(upload, '{}')
}
for (const env of [...PLATFORMS.map((p) => p.id), 'demo'])
  run(
    'npx',
    [
      'wrangler',
      'deploy',
      '-c',
      'wrangler.proxy.jsonc',
      '--env',
      env,
      ...domainFlag(`onehuman-${env}`),
    ],
    {
      stdio: 'inherit',
    },
  )

console.log(`\nOneHuman:   ${WEB}`)
console.log(`Connect:    ${WEB}/connect`)
console.log(`Dashboard:  ${DEMO}`)
for (const p of PLATFORMS) console.log(`${p.name.padEnd(11)} ${p.origin}`)
