// Starts a brand-new agent: creates its key and prints the owner's link to register it.
// Usage: OWNER_ACCOUNT=<your testnet account> pnpm --filter @onehuman/agent-mcp run new-agent
import type { NetworkName } from '@onehuman/chain'
import { loadOrCreateAgentKey, newAgentKeyFile, newAgentLink } from './agent-identity.ts'
import { DATA_DIR } from './env.ts'

const ownerAccount = process.env.OWNER_ACCOUNT?.trim()
if (!ownerAccount) {
  console.error('Set OWNER_ACCOUNT to the Concordium account that will own the agent.')
  process.exit(1)
}
const network = (process.env.NETWORK ?? 'testnet') as NetworkName
const { key, created } = await loadOrCreateAgentKey(newAgentKeyFile(DATA_DIR))
console.log(
  created ? 'Created a key for the new agent.' : 'Reusing the key already waiting for a new agent.',
)
console.log(`Agent key: ${key.publicKeyHex}`)
const link = await newAgentLink({
  key,
  ownerAccount,
  network,
  webUrl: process.env.WEB_URL ?? 'http://localhost:5173',
})
console.log(`Open this as the owner to register the agent:\n${link}`)
console.log('Then start the agent with AGENT_TOKEN_ID set to the number the page shows.')
