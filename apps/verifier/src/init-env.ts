// Creates a local .env with fresh secrets and one API key per example platform.
// Usage: pnpm --filter @onehuman/verifier run env:init
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'

const ENV_FILE = new URL('../.env', import.meta.url).pathname
if (existsSync(ENV_FILE)) {
  console.log(
    `${ENV_FILE} already exists. Delete it first to start over (this changes every code).`,
  )
  process.exit(0)
}

const key = (prefix: string) => `${prefix}_${randomBytes(24).toString('base64url')}`
const platforms = [
  ['nimbus', 'Nimbus', 'http://localhost:5176'],
  ['quill', 'Quill', 'http://localhost:5177'],
  ['atlas', 'Atlas', 'http://localhost:5178'],
].map(([id, name, origin]) => `${id}|${name}|${origin}|${key('sk')}`)

await writeFile(
  ENV_FILE,
  `# Local verifier settings. Ignored by git. Testnet only.
NETWORK=testnet
IDENTITY_PROVIDERS=0
WEB_ORIGIN=http://localhost:5173

# Keys every person code; changing it makes every returning person look new.
MASTER_SECRET=${randomBytes(32).toString('hex')}
ADMIN_KEY=${key('admin')}

# id|name|origin|apiKey for each platform allowed to use this verifier.
PLATFORMS=${platforms.join(',')}

# The testnet account that pays for request anchors (about a cent each), and its signing key.
# Export the key from the Concordium wallet. Never use a mainnet key here.
ANCHOR_ACCOUNT=
ANCHOR_SIGN_KEY=
`,
  { mode: 0o600 },
)
console.log(`Wrote ${ENV_FILE}. Fill in ANCHOR_ACCOUNT and ANCHOR_SIGN_KEY to enable approvals.`)
