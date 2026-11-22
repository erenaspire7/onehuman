// Prints the link an agent's owner opens to link the agent's key in the Agent Registry.
// Usage: AGENT_TOKEN_ID=1417 pnpm --filter @onehuman/agent-mcp run setup-link
import { adoptNewAgentKey, loadOrCreateAgentKey, setupLink } from './agent-identity.ts'
import { DATA_DIR, readAgentEnv } from './env.ts'

const env = readAgentEnv(process.env)
await adoptNewAgentKey({
  dataDir: DATA_DIR,
  keyFile: env.keyFile,
  agentTokenId: env.agentTokenId,
  network: env.network,
}).catch(() => false)
const { key, created } = await loadOrCreateAgentKey(env.keyFile)
if (created) console.log(`Created a new key for agent #${env.agentTokenId} at ${env.keyFile}`)
console.log(`Agent key: ${key.publicKeyHex}`)
const link = await setupLink({
  key,
  agentTokenId: env.agentTokenId,
  network: env.network,
  webUrl: env.webUrl,
})
console.log(
  link
    ? `Open this as the agent's owner:\n${link}`
    : 'This key is already linked to the agent. Nothing to do.',
)
