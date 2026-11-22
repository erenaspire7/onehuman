// The owner's one-time setup: link the agent's own key to the agent in the Agent Registry,
// so platforms can tell the real agent from anyone claiming to be it. Two modes:
//   ?agent=<id>&key&sig   an existing agent gets its key linked
//   ?owner=<account>&key&sig   a brand-new agent is registered with its key already linked
//   ?connect=<token>   a hosted connector (ChatGPT, the Claude app): connect the wallet first,
//                      then OneHuman signs for the account and it continues as a new agent
import {
  createRegistryClient,
  ED25519_KEY_NAMESPACE,
  type ExternalKey,
  type RegistryContracts,
} from '@onehuman/chain/registry'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Masthead } from '../components/Layout.tsx'
import { api, shortAccount } from '../lib/api.ts'
import {
  selectedAccount,
  sendContractCall,
  WalletError,
  WALLET_INSTALL_URL,
} from '../lib/wallet.ts'

type Status = {
  registered: boolean
  linked: boolean
  owner: string
  takenBy: string | null
  agentId: string | null
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A hosted connector's setup link: connect the wallet, so OneHuman knows which account to sign for. */
function ConnectWallet({ token }: { token: string }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsWallet, setNeedsWallet] = useState(false)

  const start = async () => {
    setBusy(true)
    setError(null)
    setNeedsWallet(false)
    try {
      const account = await selectedAccount()
      if (!account) throw new Error('Select an account in your wallet and try again.')
      const { link } = await api.connectOwner(token, account)
      const next = new URL(link)
      navigate(`${next.pathname}${next.search}`, { replace: true })
    } catch (e) {
      if (e instanceof WalletError && e.code === 'no_wallet') setNeedsWallet(true)
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main>
      <Masthead
        title="Vouch for your assistant."
        lead="Once, from your Concordium Wallet. Afterwards your assistant gets the bigger trials on every platform that uses OneHuman, without asking you again."
      />
      <div className="container screen screen-grid">
        <article className="well panel" aria-label="Connect your wallet">
          <ol className="steps-list">
            <li>
              <div>
                <strong>Connect your wallet</strong>
                <p>Choose the account that will stand behind your assistant.</p>
              </div>
              <button className="btn btn--primary" onClick={start} disabled={busy} aria-busy={busy}>
                {busy ? 'Waiting for wallet' : 'Connect wallet'}
              </button>
            </li>
          </ol>
          {error && (
            <div className="notice error" role="alert">
              <strong>That didn’t go through</strong>
              <span>
                {error}{' '}
                {needsWallet && (
                  <a href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer">
                    Get the Concordium Wallet
                  </a>
                )}
              </span>
            </div>
          )}
        </article>
        <aside className="screen-aside">
          <h2>What happens next</h2>
          <p>
            Two transactions register your assistant in the Concordium Agent Registry, with a key
            only OneHuman holds for it. Nothing about your identity is shared yet.
          </p>
          <p>
            The first time a platform offers the bigger trial, you approve once with your Concordium
            ID. Each platform only ever learns its own code for you.
          </p>
        </aside>
      </div>
    </main>
  )
}

export function Setup() {
  const [params] = useSearchParams()
  const connectToken = params.get('connect') ?? ''
  const agentParam = params.get('agent') ?? ''
  const ownerParam = params.get('owner') ?? ''
  const isNew = !agentParam
  const publicKeyHex = (params.get('key') ?? '').toLowerCase()
  const signatureHex = params.get('sig') ?? ''
  const valid =
    (isNew ? /^[1-9A-HJ-NP-Za-km-z]{40,60}$/.test(ownerParam) : /^[0-9]+$/.test(agentParam)) &&
    /^[0-9a-f]{64}$/.test(publicKeyHex) &&
    /^[0-9a-f]{128}$/i.test(signatureHex)

  const key: ExternalKey = useMemo(
    () => ({ namespace: ED25519_KEY_NAMESPACE, keyType: 'ed25519', publicKeyHex }),
    [publicKeyHex],
  )
  const [registry, setRegistry] = useState<ReturnType<typeof createRegistryClient> | null>(null)
  const [contracts, setContracts] = useState<RegistryContracts | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState<1 | 2 | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [needsWallet, setNeedsWallet] = useState(false)

  const refresh = useCallback(
    async (client = registry): Promise<Status | null> => {
      if (!client) return null
      let owner = ownerParam
      let agentId: string | null = null
      if (isNew) {
        // The new agent is the owner's agent that has this key linked.
        for (const id of await client.agentsByOwner(owner)) {
          const agent = await client.agent(id)
          if (agent?.linkedKey?.publicKeyHex === publicKeyHex) agentId = id
        }
      } else {
        const agent = await client.agent(agentParam)
        if (!agent) throw new Error(`Agent #${agentParam} isn’t in the Agent Registry.`)
        owner = agent.ownerAccount
        if (agent.linkedKey?.publicKeyHex === publicKeyHex) agentId = agent.tokenId
      }
      const keyOwner = await client.keyOwner(key)
      const next: Status = {
        owner,
        agentId,
        registered: keyOwner === owner,
        linked: agentId !== null,
        takenBy: keyOwner && keyOwner !== owner ? keyOwner : null,
      }
      setStatus(next)
      return next
    },
    [registry, isNew, ownerParam, agentParam, key, publicKeyHex],
  )

  useEffect(() => {
    if (!valid) return
    ;(async () => {
      const config = await api.config()
      const client = createRegistryClient({ network: config.network })
      setRegistry(client)
      setContracts(await client.contracts())
      await refresh(client)
    })().catch((e: Error) => setError(e.message))
  }, [valid])

  const run = async (step: 1 | 2) => {
    if (!registry || !contracts || !status) return
    setBusy(step)
    setError(null)
    setNeedsWallet(false)
    try {
      const account = await selectedAccount()
      if (account !== status.owner) {
        throw new Error(
          `Select ${shortAccount(status.owner)}, the account ${isNew ? 'that will own' : 'that owns'} this agent, in your wallet and try again.`,
        )
      }
      if (step === 1) {
        const call = await registry.buildRegisterKey({ key, signatureHex, sender: account })
        await sendContractCall(account, call, contracts.keys.moduleRef)
      } else {
        const call = isNew
          ? await registry.buildRegisterAgent({ key, sender: account })
          : await registry.buildLinkKey({ tokenId: agentParam, key, sender: account })
        await sendContractCall(account, call, contracts.agents.moduleRef)
      }
      // The registry's index can trail the chain by a few seconds.
      for (let i = 0; i < 10; i++) {
        const next = await refresh()
        if (!next || (step === 1 ? next.registered : next.linked)) break
        await wait(3000)
      }
    } catch (e) {
      if (e instanceof WalletError && e.code === 'no_wallet') setNeedsWallet(true)
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const done = status?.registered && status.linked

  if (!valid && /^[0-9a-f]{32}$/.test(connectToken) && !ownerParam) {
    return <ConnectWallet token={connectToken} />
  }

  if (!valid) {
    return (
      <main>
        <Masthead
          title="This setup link is incomplete."
          lead="Ask your agent for its setup link again. It includes the agent or owner, its key and a signature."
        />
      </main>
    )
  }

  return (
    <main>
      <Masthead
        title={isNew ? 'Register your new agent.' : `Link agent #${agentParam} to its key.`}
        lead={
          isNew
            ? 'Two transactions from your account: record the agent’s key as yours, then register the agent with that key.'
            : 'Two transactions from the account that owns the agent record its key in the Concordium Agent Registry.'
        }
      />
      <div className="container screen screen-grid">
        <article className="well panel" aria-label="Key registration">
          <dl className="fields">
            <div>
              <dt>Owner account</dt>
              <dd className="readout">{status?.owner ?? 'loading'}</dd>
            </div>
            <div>
              <dt>Agent key</dt>
              <dd className="readout">
                {publicKeyHex.slice(0, 16)}…{publicKeyHex.slice(-8)}
              </dd>
            </div>
          </dl>

          <ol className="steps-list">
            {[
              {
                n: 1 as const,
                title: 'Register the key to your account',
                body: 'Records that you control this key, using the signature your agent made.',
                ok: status?.registered,
              },
              {
                n: 2 as const,
                title: isNew ? 'Register the agent' : 'Link the key to your agent',
                body: isNew
                  ? 'Mints the agent to your account, with this key linked from the start.'
                  : 'Points your agent’s registry entry at this key.',
                ok: status?.linked,
              },
            ].map((s) => (
              <li key={s.n} className={s.ok ? 'ok' : ''}>
                <div>
                  <strong>
                    {s.n}. {s.title}
                  </strong>
                  <p>{s.body}</p>
                </div>
                {status &&
                  (s.ok ? (
                    <span className="readout live">done</span>
                  ) : (
                    <button
                      className="btn btn--primary"
                      onClick={() => run(s.n)}
                      disabled={
                        busy !== null ||
                        (s.n === 2 && !status.registered) ||
                        Boolean(status.takenBy)
                      }
                      aria-busy={busy === s.n}
                    >
                      {busy === s.n ? 'Waiting for wallet' : 'Sign in wallet'}
                    </button>
                  ))}
              </li>
            ))}
          </ol>

          {status?.takenBy && (
            <div className="notice error" role="alert">
              <strong>This key belongs to another account</strong>
              It’s registered to {shortAccount(status.takenBy)}. Ask your agent to create a new key.
            </div>
          )}
          {error && (
            <div className="notice error" role="alert">
              <strong>That didn’t go through</strong>
              <span>
                {error}{' '}
                {needsWallet && (
                  <a href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer">
                    Get the Concordium Wallet
                  </a>
                )}
              </span>
            </div>
          )}
          {done && (
            <div className="result" role="status">
              <span className="readout live">{isNew ? 'agent registered' : 'key linked'}</span>
              <strong>platforms can now recognise agent #{status.agentId}</strong>
              <small className="muted">
                {connectToken ? (
                  'Go back to your chat and ask your assistant to try again.'
                ) : isNew ? (
                  <>
                    Start your agent with{' '}
                    <span className="readout">AGENT_TOKEN_ID={status.agentId}</span>
                  </>
                ) : (
                  'Tell your agent to try signing up again.'
                )}
              </small>
            </div>
          )}
        </article>

        <aside className="screen-aside">
          <h2>Why two transactions</h2>
          <p>
            The first proves you control the agent’s key: the key signed a message naming your
            account. The second points the agent’s registry entry at that key.
          </p>
          <p>
            Afterwards, only someone holding the key can sign up as this agent. Copying its number
            is not enough.
          </p>
        </aside>
      </div>
    </main>
  )
}
