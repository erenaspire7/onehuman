// A scripted agent for rehearsals and backup takes. It uses the real MCP server over stdio:
// sign up to Nimbus, work until credits run low, wait for the human, then sign up to Quill and Atlas.
// Usage: AGENT_TOKEN_ID=1417 pnpm --filter @onehuman/agent-mcp run demo [-- --wait-minutes 10]
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const waitArg = process.argv.indexOf('--wait-minutes')
const WAIT_MS = Number(waitArg === -1 ? 10 : process.argv[waitArg + 1]) * 60_000
const stamp = () => new Date().toTimeString().slice(0, 8)
const say = (tool: string, text: string) => console.log(`\n[${stamp()}] ${tool}\n${text}`)

const client = new Client({ name: 'demo-agent', version: '0' })
await client.connect(
  new StdioClientTransport({
    command: 'npx',
    args: ['tsx', new URL('../src/server.ts', import.meta.url).pathname],
    env: { ...(process.env as Record<string, string>) },
  }),
)
const use = async (name: string, args: Record<string, string> = {}) => {
  const result = await client.callTool({ name, arguments: args })
  return (result.content as { text: string }[])[0]!.text
}

say('sign_up_for_trial Nimbus', await use('sign_up_for_trial', { platform: 'Nimbus' }))
let message = ''
for (let step = 1; step <= 10 && !/approve you once|\$5 trial/.test(message); step++) {
  message = await use('generate', { platform: 'Nimbus', prompt: `Step ${step} of the task` })
}
say('generate Nimbus', message)

const deadline = Date.now() + WAIT_MS
let status = message
while (!/\$5 trial/.test(status) && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 3000))
  status = await use('check_trial', { platform: 'Nimbus' })
}
say('check_trial Nimbus', status)
if (/\$5 trial/.test(status)) {
  say('sign_up_for_trial Quill', await use('sign_up_for_trial', { platform: 'Quill' }))
  say('sign_up_for_trial Atlas', await use('sign_up_for_trial', { platform: 'Atlas' }))
}
await client.close()
