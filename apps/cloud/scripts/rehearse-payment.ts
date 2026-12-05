// Rehearses an assistant paying beyond its trial over x402, against a deployment. As the person:
// sign in, set a monthly cap and deposit CCD into the budget account. As the assistant: work on
// Nimbus until the trial runs out, and watch it buy more credits and carry on.
//
// Usage: pnpm --filter @onehuman/cloud run rehearse:payment -- --connector <url> --agent <id>
// (the connector and agent that `run rehearse` printed). With --fund-only, it only does the
// person's part (cap and deposit) for --agent, so an assistant in a real chat can do the rest. Reads TEST_OWNER_SIGN_KEY and
// BUDGET_ACCOUNT from apps/verifier/.env.
import {
  AccountAddress,
  buildAccountSigner,
  CcdAmount,
  ConcordiumGRPCWebClient,
  signMessage,
  Transaction,
  TransactionExpiry,
  TransactionHash,
} from '@concordium/web-sdk'

const args = process.argv.slice(2)
const option = (name: string, fallback = '') => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : (args[i + 1] ?? fallback)
}
const CONNECTOR = option('connector')
const AGENT = option('agent')
const FUND_ONLY = args.includes('--fund-only')
const WEB = new URL(CONNECTOR || 'https://onehuman.erenaspire7-xyz.workers.dev').origin
const OWNER = process.env.TEST_OWNER_ACCOUNT ?? '4br2sLg5y6YQz4gaEduKT6MLmvJQTCpBKrLYhzkzp5Vq97js9U'
const BUDGET = process.env.BUDGET_ACCOUNT?.trim()
const KEY = process.env.TEST_OWNER_SIGN_KEY?.trim()
if ((!CONNECTOR && !FUND_ONLY) || !AGENT || !BUDGET || !KEY) {
  console.error('Pass --connector and --agent; set BUDGET_ACCOUNT and TEST_OWNER_SIGN_KEY.')
  process.exit(1)
}
const signer = buildAccountSigner(KEY)
const grpc = new ConcordiumGRPCWebClient('https://grpc.testnet.concordium.com', 20000, {
  timeout: 30_000,
})
const say = (line: string) => console.log(`[${new Date().toTimeString().slice(0, 8)}] ${line}`)

async function api<T>(path: string, body?: unknown, token?: string): Promise<T> {
  const response = await fetch(`${WEB}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = (await response.json()) as T & { error?: string; message?: string }
  if (!response.ok) throw new Error(`${path}: ${response.status} ${json.message ?? json.error}`)
  return json
}

async function tool(name: string, args: Record<string, string>): Promise<string> {
  const response = await fetch(CONNECTOR, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  })
  const raw = await response.text()
  const data = raw.includes('data: ') ? raw.slice(raw.indexOf('data: ') + 6) : raw
  return (JSON.parse(data) as { result: { content: { text: string }[] } }).result.content[0]!.text
}

// ---- As the person ----
const { message } = await api<{ message: string }>('/v1/owner/challenge', { account: OWNER })
const signature = await signMessage(AccountAddress.fromBase58(OWNER), message, signer)
const { token } = await api<{ token: string }>('/v1/owner/session', { message, signature })
say('Signed in as the owner.')
await api(`/v1/owner/assistants/${AGENT}/budget`, { capCcd: 1 }, token)
say('Set a monthly cap of 1 CCD.')

const sender = AccountAddress.fromBase58(OWNER)
const { nonce } = await grpc.getNextAccountNonce(sender)
const deposit = Transaction.transfer({
  amount: CcdAmount.fromMicroCcd(2_000_000n),
  toAddress: AccountAddress.fromBase58(BUDGET),
})
  .addMetadata({ sender, nonce, expiry: TransactionExpiry.futureMinutes(10) })
  .build()
const depositHash = await grpc.sendTransaction(await Transaction.signAndFinalize(deposit, signer))
say(`Deposited 2 CCD into the budget account: ${TransactionHash.toHexString(depositHash)}`)
await grpc.waitForTransactionFinalization(depositHash, 120_000)
const funded = await api<{ balanceMicro: number }>(
  `/v1/owner/assistants/${AGENT}/deposit`,
  { transaction: TransactionHash.toHexString(depositHash) },
  token,
)
say(`Budget balance: ${funded.balanceMicro / 1e6} CCD.`)

if (FUND_ONLY) process.exit(0)

// ---- As the assistant ----
say(await tool('sign_up_for_trial', { platform: 'Nimbus' }))
for (let i = 1; i <= 15; i++) {
  const out = await tool('generate', {
    platform: 'Nimbus',
    prompt: `Write one line about step ${i}.`,
  })
  const tail = out.split('\n\n').slice(1).join(' | ')
  say(`call ${i}: ${tail.slice(0, 200)}`)
  if (/bought \d+ more credits/.test(out)) {
    say('The assistant paid over x402 and carried on.')
    break
  }
  if (/out of credits/.test(out)) break
}

const { assistants } = await api<{
  assistants: {
    agentTokenId: string
    budget: {
      balanceMicro: number
      spentThisMonthMicro: number
      payments: { transaction: string }[]
    }
  }[]
}>('/v1/owner/assistants', undefined, token)
const budget = assistants.find((a) => a.agentTokenId === AGENT)?.budget
console.log(
  `\nBudget now: ${(budget?.balanceMicro ?? 0) / 1e6} CCD, spent this month ${(budget?.spentThisMonthMicro ?? 0) / 1e6} CCD`,
)
for (const p of budget?.payments ?? [])
  console.log(`  https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=${p.transaction}`)
