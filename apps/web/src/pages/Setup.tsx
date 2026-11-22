// The owner's one-time setup: link the agent's own key to the agent in the Agent Registry,
// so platforms can tell the real agent from anyone claiming to be it.
import {
  createRegistryClient,
  ED25519_KEY_NAMESPACE,
  type ExternalKey,
  type RegistryContracts,
} from '@onehuman/chain/registry'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, shortAccount } from '../lib/api.ts'
import {
  selectedAccount,
  sendContractCall,
  WalletError,
  WALLET_INSTALL_URL,
} from '../lib/wallet.ts'

type Status = { registered: boolean; linked: boolean; owner: string; takenBy: string | null }

export function Setup() {
  const [params] = useSearchParams()
  const agentTokenId = params.get('agent') ?? ''
  const publicKeyHex = (params.get('key') ?? '').toLowerCase()
  const signatureHex = params.get('sig') ?? ''
  const valid =
    /^[0-9]+$/.test(agentTokenId) &&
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
    async (client = registry) => {
      if (!client) return
      const agent = await client.agent(agentTokenId)
      if (!agent) throw new Error(`Agent #${agentTokenId} isn’t in the Agent Registry.`)
      const keyOwner = await client.keyOwner(key)
      setStatus({
        owner: agent.ownerAccount,
        registered: keyOwner === agent.ownerAccount,
        linked: agent.linkedKey?.publicKeyHex === publicKeyHex,
        takenBy: keyOwner && keyOwner !== agent.ownerAccount ? keyOwner : null,
      })
    },
    [registry, agentTokenId, key, publicKeyHex],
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
          `Select ${shortAccount(status.owner)}, the account that owns this agent, in your wallet and try again.`,
        )
      }
      if (step === 1) {
        const call = await registry.buildRegisterKey({ key, signatureHex, sender: account })
        await sendContractCall(account, call, contracts.keys.moduleRef)
      } else {
        const call = await registry.buildLinkKey({ tokenId: agentTokenId, key, sender: account })
        await sendContractCall(account, call, contracts.agents.moduleRef)
      }
      await refresh()
    } catch (e) {
      if (e instanceof WalletError && e.code === 'no_wallet') setNeedsWallet(true)
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const done = status?.registered && status.linked

  if (!valid) {
    return (
      <main className="screen">
        <div className="container screen-intro">
          <h1>this setup link is incomplete</h1>
          <p className="lead">
            Ask your agent for its setup link again. It includes the agent number, its key and a
            signature.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="screen">
      <div className="container screen-grid">
        <section className="screen-intro">
          <h1>link agent #{agentTokenId} to its key</h1>
          <p className="lead">
            Two transactions from the account that owns the agent record its key in the Concordium
            Agent Registry. Then platforms can tell your agent from anyone claiming to be it.
          </p>
        </section>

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
                title: 'Link the key to your agent',
                body: 'Points your agent’s registry entry at this key.',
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
                      {busy === s.n ? 'waiting for wallet' : 'sign in wallet'}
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
              <span className="readout live">key linked</span>
              <strong>platforms can now recognise agent #{agentTokenId}</strong>
              <small className="muted">Tell your agent to try signing up again.</small>
            </div>
          )}
        </article>
      </div>
    </main>
  )
}
