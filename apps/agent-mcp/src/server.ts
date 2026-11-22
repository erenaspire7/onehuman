#!/usr/bin/env -S npx tsx
// The MCP server. Add it to an agent (see .mcp.json at the repo root) and the agent can sign up
// for trials on platforms that use OneHuman.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createAgentSigner } from '@onehuman/sdk'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'
import { adoptNewAgentKey, loadOrCreateAgentKey, setupLink } from './agent-identity.ts'
import { DATA_DIR, readAgentEnv } from './env.ts'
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

const names = Object.keys(env.platforms) as [string, ...string[]]
const platform = z.enum(names).describe('Which platform')
const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })
const safely = async (work: () => Promise<string>) => {
  try {
    return text(await work())
  } catch (error) {
    return { ...text(error instanceof Error ? error.message : String(error)), isError: true }
  }
}

const server = new McpServer({ name: 'onehuman-trials', version: '0.1.0' })

server.registerTool(
  'list_platforms',
  {
    description:
      'List the AI platforms you can get a free trial on through OneHuman, and your credits on each.',
    inputSchema: {},
  },
  () => safely(() => trials.listPlatforms()),
)

server.registerTool(
  'sign_up_for_trial',
  {
    description:
      'Sign up for a free trial on a platform. Proves you are your registered agent, so you start on the small trial ' +
      'and can be upgraded once your human approves you. Never asks your human anything by itself.',
    inputSchema: { platform },
  },
  ({ platform }) => safely(() => trials.signUp(platform)),
)

server.registerTool(
  'check_trial',
  {
    description:
      'Check your trial and credits on a platform, including whether your human approved you.',
    inputSchema: { platform },
  },
  ({ platform }) => safely(() => trials.checkTrial(platform)),
)

server.registerTool(
  'generate',
  {
    description:
      'Run a prompt on a platform, spending trial credits. When credits run low it returns a link for your human ' +
      'to approve you once; pass that link on to them.',
    inputSchema: { platform, prompt: z.string().min(1).describe('The prompt to run') },
  },
  ({ platform, prompt }) => safely(() => trials.generate(platform, prompt)),
)

server.registerTool(
  'get_setup_link',
  {
    description:
      'Get the link your human opens to link your key to you in the Concordium Agent Registry. ' +
      'Only needed once, or if a platform could not confirm who you are.',
    inputSchema: {},
  },
  () =>
    safely(
      async () =>
        (await link()) ?? 'Your key is already linked to you in the Agent Registry. Nothing to do.',
    ),
)

await server.connect(new StdioServerTransport())
