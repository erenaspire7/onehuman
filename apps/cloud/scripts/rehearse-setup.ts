// Rehearses the hosted connector's setup against a deployment, standing in for the person's wallet
// for the registry transactions. Only the Concordium ID proof still needs the real wallet: the
// script stops there and prints the approval link.
//
// Usage: pnpm --filter @onehuman/cloud run rehearse -- [--web https://onehuman.<sub>.workers.dev]
// Reads TEST_OWNER_SIGN_KEY (and optionally TEST_OWNER_ACCOUNT) from apps/verifier/.env: the
// signing key of a TESTNET account, exported from the Concordium Wallet.
import {
  buildAccountSigner,
  ConcordiumGRPCWebClient,
  Transaction,
  TransactionHash,
} from '@concordium/web-sdk'

const args = process.argv.slice(2)
const option = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : (args[i + 1] ?? fallback)
}
const WEB = option('web', 'https://onehuman.erenaspire7-xyz.workers.dev').replace(/\/$/, '')
const OWNER = process.env.TEST_OWNER_ACCOUNT ?? '4br2sLg5y6YQz4gaEduKT6MLmvJQTCpBKrLYhzkzp5Vq97js9U'
const SIGN_KEY = process.env.TEST_OWNER_SIGN_KEY?.trim()
if (!SIGN_KEY) {
  console.error('Set TEST_OWNER_SIGN_KEY in apps/verifier/.env (a testnet account key).')
  process.exit(1)
}
const signer = buildAccountSigner(SIGN_KEY)
const grpc = new ConcordiumGRPCWebClient('https://grpc.testnet.concordium.com', 20000, {
  timeout: 30_000,
})
const say = (line: string) => console.log(`[${new Date().toTimeString().slice(0, 8)}] ${line}`)

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${WEB}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const body = (await response.json().catch(() => ({}))) as T & { error?: string; message?: string }
  if (!response.ok) throw new Error(`${path}: ${response.status} ${body.message ?? body.error}`)
  return body
}

/** What the assistant does: calls a tool over MCP and gets the setup link back. */
async function askAssistant(connectorUrl: string): Promise<string> {
  const response = await fetch(connectorUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'sign_up_for_trial', arguments: { platform: 'Nimbus' } },
    }),
  })
  const token = /setup\?connect=([0-9a-f]{32})/.exec(await response.text())?.[1]
  if (!token) throw new Error('The connector did not hand back a setup link.')
  return token
}

interface Status {
  registered: boolean
  agentId: string | null
  vouched: boolean
  sponsored: boolean
}

const { url } = await json<{ url: string }>('/v1/connect', { method: 'POST' })
say(`Connector made: ${url.replace(/[0-9a-f]{48}$/, '…')}`)
const token = await askAssistant(url)
say(`The assistant handed back its setup link: ${WEB}/setup?connect=${token}`)

let status = await json<Status>(`/v1/connect/${token}/owner`, {
  method: 'POST',
  body: JSON.stringify({ ownerAccount: OWNER }),
})
say(`Owner set to ${OWNER.slice(0, 6)}…${OWNER.slice(-4)}. Sponsored: ${status.sponsored}`)

const hashes: string[] = []
while (!status.agentId) {
  const tx = await json<{ step: 'key' | 'agent'; transaction: string }>(
    `/v1/connect/${token}/sponsor`,
    { method: 'POST' },
  )
  const signable = Transaction.fromJSONString(tx.transaction, Transaction.signableFromJSON)
  const hash = await grpc.sendTransaction(await Transaction.signAndFinalize(signable, signer))
  const hex = TransactionHash.toHexString(hash)
  hashes.push(hex)
  say(`Signed the sponsored ${tx.step} transaction as the owner: ${hex}`)
  const outcome = await grpc.waitForTransactionFinalization(hash, 180_000)
  const summary = outcome.summary as {
    type?: string
    transactionType?: string
    cost?: unknown
    sponsorDetails?: unknown
  }
  if (summary.type === 'accountTransaction' && summary.transactionType === 'failed')
    throw new Error(`The ${tx.step} transaction failed on chain.`)
  say(`Finalized in block ${outcome.blockHash.toString().slice(0, 12)}…`)
  for (let i = 0; i < 12; i++) {
    status = await json<Status>(`/v1/connect/${token}`)
    if (tx.step === 'key' ? status.registered : status.agentId) break
    await new Promise((r) => setTimeout(r, 2500))
  }
}
say(`Registered as agent #${status.agentId}.`)

const vouch = await json<{ approvalId?: string; vouched?: boolean }>(`/v1/connect/${token}/vouch`, {
  method: 'POST',
})
console.log('\nTransactions (testnet):')
for (const h of hashes)
  console.log(`  https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=${h}`)
console.log(
  vouch.approvalId
    ? `\nThe one human step: prove your Concordium ID at\n  ${WEB}/approve/${vouch.approvalId}\n` +
        `Then the assistant gets the $5 trial at its first sign-up. Connector: ${url}`
    : '\nAlready vouched for.',
)
