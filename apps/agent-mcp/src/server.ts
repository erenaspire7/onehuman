#!/usr/bin/env -S npx tsx
// The MCP server. Add it to an agent (see .mcp.json at the repo root) and the agent can sign up
// for trials on platforms that use OneHuman.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createAgentSigner } from '@onehuman/sdk'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { adoptNewAgentKey, loadOrCreateAgentKey, setupLink } from './agent-identity.ts'
import { DATA_DIR, readAgentEnv } from './env.ts'
import { registerTools } from './tools.ts'
import { createTrials } from './trials.ts'

const env = readAgentEnv(process.env)
await adoptNewAgentKey({
  dataDir: DATA_DIR,
  keyFile: env.keyFile,
  agentTokenId: env.agentTokenId,
  network: env.network,
}).catch(() => false)
const { key } = await loadOrCreateAgentKey(env.keyFile)
const link = () =>
  setupLink({ key, agentTokenId: env.agentTokenId, network: env.network, webUrl: env.webUrl })

const trials = createTrials({
  platforms: env.platforms,
  agentTokenId: env.agentTokenId,
  signer: createAgentSigner({ key, agentTokenId: env.agentTokenId, verifierUrl: env.onehumanUrl }),
  setupLink: () => link().catch(() => null),
  accounts: {
    load: () =>
      readFile(env.accountsFile, 'utf8').then(
        (text) => JSON.parse(text) as Record<string, string>,
        () => ({}),
      ),
    async save(accounts) {
      await mkdir(dirname(env.accountsFile), { recursive: true })
      await writeFile(env.accountsFile, JSON.stringify(accounts, null, 2), { mode: 0o600 })
    },
  },
})

const server = new McpServer({ name: 'onehuman-trials', version: '0.1.0' })
registerTools(server, {
  platforms: Object.keys(env.platforms),
  trials,
  setupLink: () => link(),
})

await server.connect(new StdioServerTransport())
