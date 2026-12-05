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
import { api, shortAccount, type ConnectStatus } from '../lib/api.ts'
import {
  selectedAccount,
  sendContractCall,
  sendSponsored,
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

/**
 * A hosted connector's setup: three steps on one page. Connect the wallet; register the assistant
 * (two transactions, OneHuman pays the fees); prove a Concordium ID once. Wallets that can't take
 * sponsored transactions fall back to the classic setup link, where the person pays the fees.
 */
function ConnectSetup({ token }: { token: string }) {
  const navigate = useNavigate()
  const [status, setStatus] = useState<ConnectStatus | null>(null)
  const [account, setAccount] = useState<string | null>(null)
  const [busy, setBusy] = useState<1 | 2 | 3 | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [needsWallet, setNeedsWallet] = useState(false)

  useEffect(() => {
    api
      .connectStatus(token)
      .then(setStatus)
      .catch((e: Error) => setError(e.message))
  }, [token])

  const attempt = async (step: 1 | 2 | 3, work: () => Promise<void>) => {
    setBusy(step)
    setError(null)
    setNeedsWallet(false)
    try {
      await work()
    } catch (e) {
      if (e instanceof WalletError && e.code === 'no_wallet') setNeedsWallet(true)
      setError((e as Error).message)
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const connect = () =>
    attempt(1, async () => {
      const selected = await selectedAccount()
      if (!selected) throw new Error('Select an account in your wallet and try again.')
      const next = await api.connectOwner(token, selected)
      setAccount(selected)
      setStatus(next)
    })

  // The registry's index can trail the chain by a few seconds.
  const settle = async (done: (s: ConnectStatus) => boolean) => {
    for (let i = 0; i < 12; i++) {
      const next = await api.connectStatus(token)
      setStatus(next)
      if (done(next)) return next
      await wait(2500)
    }
    throw new Error('The registry is taking a while to catch up. Try again in a moment.')
  }

  // After a reload the wallet isn't asked again: the owner is already on record.
  const owner = account ?? status?.ownerAccount ?? null

  const register = () =>
    attempt(2, async () => {
      if (!owner) return
      if (!status?.sponsored) {
        const { link } = await api.connectOwner(token, owner)
        navigate(new URL(link).pathname + new URL(link).search)
        return
      }
      try {
        while (true) {
          const now = await api.connectStatus(token)
          if (now.agentId) break
          const tx = await api.connectSponsor(token)
          setProgress(
            tx.step === 'key'
              ? 'Approve 1 of 2 in your wallet: record the assistant’s key as yours.'
              : 'Approve 2 of 2 in your wallet: register your assistant.',
          )
          await sendSponsored(owner, tx.transaction, tx.schema)
          setProgress('Recording it on Concordium…')
          await settle((s) => (tx.step === 'key' ? s.registered : Boolean(s.agentId)))
        }
      } catch (e) {
        if (e instanceof WalletError && e.code === 'unsupported') {
          // An older wallet: the classic setup, where the person pays the fees.
          const { link } = await api.connectOwner(token, owner)
          navigate(new URL(link).pathname + new URL(link).search)
          return
        }
        throw e
      }
    })

  const vouch = () =>
    attempt(3, async () => {
      const result = await api.connectVouch(token)
      if (result.approvalId) navigate(`/approve/${result.approvalId}`)
      else setStatus(await api.connectStatus(token))
    })

  const connected = Boolean(owner)
  const registered = Boolean(status?.agentId)
  const vouched = Boolean(status?.vouched)
  const steps = [
    {
      n: 1 as const,
      title: 'Connect your wallet',
      body: 'Choose the account that will stand behind your assistant.',
      ok: connected,
      ready: true,
      action: connect,
      label: 'Connect wallet',
    },
    {
      n: 2 as const,
      title: 'Register your assistant',
      body: status?.sponsored
        ? 'Two approvals in your wallet. OneHuman pays the fees, so you need no CCD.'
        : 'Two approvals in your wallet, which record your assistant in the Agent Registry.',
      ok: registered,
      ready: connected,
      action: register,
      label: 'Register',
    },
    {
      n: 3 as const,
      title: 'Prove you’re a real person',
      body: 'Once, with your Concordium ID. Platforms only ever get a code, never who you are.',
      ok: vouched,
      ready: registered,
      action: vouch,
      label: 'Prove once',
    },
  ]

  return (
    <main>
      <Masthead
        title={
          vouched ? (
            'Your assistant is vouched for.'
          ) : (
            <>
              Vouch for your assistant, <em>once.</em>
            </>
          )
        }
        lead={
          vouched
            ? 'Go back to your chat and say you’re done: your assistant carries on where it left off. Every platform that uses OneHuman gives it the bigger trial from its first sign-up.'
            : 'Three steps in your Concordium Wallet, about a minute. After that, your assistant never needs to ask you again.'
        }
      />
      <div className="container screen screen-grid">
        <article className="well panel" aria-label="Set up your assistant">
          <ol className="steps-list">
            {steps.map((s) => (
              <li key={s.n} className={s.ok ? 'ok' : ''}>
                <div>
                  <strong>
                    {s.n}. {s.title}
                  </strong>
                  <p>{busy === s.n && progress ? progress : s.body}</p>
                </div>
                {s.ok ? (
                  <span className="readout live">done</span>
                ) : (
                  <button
                    className="btn btn--primary"
                    onClick={s.action}
                    disabled={busy !== null || !s.ready || !status}
                    aria-busy={busy === s.n}
                  >
                    {busy === s.n ? 'Waiting for wallet' : s.label}
                  </button>
                )}
              </li>
            ))}
          </ol>
          {status?.agentId && (
            <p className="muted small">
              Registered as agent #{status.agentId} in the Concordium Agent Registry.
            </p>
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
          {vouched && (
            <div className="result" role="status">
              <span className="readout live">vouched</span>
              <strong>your assistant can sign up anywhere</strong>
              <small className="muted">
                Go back to your chat and say you’re done. Your assistant carries on.
              </small>
            </div>
          )}
        </article>
        <aside className="screen-aside">
          {!vouched && (
            <>
              <h2>No Concordium ID yet?</h2>
              <p>
                Install the{' '}
                <a href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer">
                  Concordium Wallet
                </a>{' '}
                and create an identity in it with one of Concordium’s identity providers. You’ll
                need an ID document, and the wallet walks you through it. Then come back to this
                page: your link still works.
              </p>
              <p>
                Until then, the platforms’ usual sign-up still works for you, and your assistant can
                still help with everything else.
              </p>
            </>
          )}
          <h2>What you’re agreeing to</h2>
          <p>
            Your assistant gets its own key, which OneHuman holds for it. The two approvals record
            in the Concordium Agent Registry that the key and the assistant are yours.
          </p>
          <p>
            Your Concordium ID shares your document number and issuer with OneHuman only. Each
            platform gets a different code for you, so none can link you to another.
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
    return <ConnectSetup token={connectToken} />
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
                  <a href={`/setup?connect=${connectToken}`}>
                    Next: prove you’re a real person, once
                  </a>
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
