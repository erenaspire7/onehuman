// Settings for the agent, from its environment (for example the env block in .mcp.json).
import type { NetworkName } from '@onehuman/chain'

export const DATA_DIR = new URL('../data/', import.meta.url).pathname

export function readAgentEnv(env: Record<string, string | undefined>) {
  const agentTokenId = env.AGENT_TOKEN_ID?.trim()
  if (!agentTokenId || !/^[0-9]+$/.test(agentTokenId)) {
    throw new Error('Set AGENT_TOKEN_ID to your agent’s number in the Concordium Agent Registry.')
  }
  // "Name=url,Name=url". Defaults to the local example products.
  const platforms = Object.fromEntries(
    (
      env.TRIAL_PLATFORMS ??
      'Nimbus=http://localhost:5176,Quill=http://localhost:5177,Atlas=http://localhost:5178'
    )
      .split(',')
      .map((entry) => entry.split('=').map((s) => s.trim()))
      .filter((pair): pair is [string, string] => Boolean(pair[0] && pair[1])),
  )
  return {
    agentTokenId,
    platforms,
    network: (env.NETWORK ?? 'testnet') as NetworkName,
    onehumanUrl: env.ONEHUMAN_URL ?? 'http://localhost:8787',
    webUrl: env.WEB_URL ?? 'http://localhost:5173',
    keyFile: env.AGENT_KEY_FILE ?? `${DATA_DIR}agent-${agentTokenId}.pem`,
    accountsFile: `${DATA_DIR}accounts-${agentTokenId}.json`,
  }
}
