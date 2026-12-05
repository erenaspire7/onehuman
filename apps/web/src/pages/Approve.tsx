// Where an agent's owner approves it, once, with their Concordium wallet.
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Masthead } from '../components/Layout.tsx'
import { api, ApiError, shortAccount, type Approval } from '../lib/api.ts'
import { requestProof, WalletError, WALLET_INSTALL_URL } from '../lib/wallet.ts'

type Step = 'idle' | 'preparing' | 'wallet' | 'checking' | 'done'

const STEPS: { key: Exclude<Step, 'idle' | 'done'>; label: string; hint: string }[] = [
  {
    key: 'preparing',
    label: 'Preparing the request',
    hint: 'Recorded on Concordium, so the wallet can trust it',
  },
  { key: 'wallet', label: 'Approve in your wallet', hint: 'Check the details, then approve' },
  { key: 'checking', label: 'Checking the proof', hint: 'Usually a couple of seconds' },
]

// What each failure means for the person in front of the screen.
function explain(
  error: unknown,
  approval: Approval | null,
): { title: string; body: string; install?: boolean } {
  if (error instanceof WalletError) {
    if (error.code === 'no_wallet')
      return {
        title: 'No Concordium Wallet in this browser',
        body: 'Install the Concordium Wallet extension, set up your identity, then reload this page.',
        install: true,
      }
    if (error.code === 'declined') return { title: 'Nothing was shared', body: error.message }
    return { title: 'The wallet ran into a problem', body: error.message }
  }
  if (error instanceof ApiError) {
    const owner = approval ? shortAccount(approval.ownerAccount) : 'the owner account'
    switch (error.code) {
      case 'wrong_account':
        return {
          title: 'That proof came from another account',
          body: `Only the account that owns this agent can approve it. In the wallet's proof prompt, choose ${owner} and try again.`,
        }
      case 'owner_changed':
        return {
          title: 'This agent changed hands',
          body: 'The agent has a new owner since it asked. Ask it for a fresh link.',
        }
      case 'session_expired':
        return {
          title: 'This link has expired',
          body: 'Links last a day. Ask your agent for a fresh one; it gets one on its next check.',
        }
      case 'proof_issuer_not_allowed':
        return {
          title: 'Identity provider not accepted',
          body: 'OneHuman does not accept identities from this provider yet.',
        }
      case 'proof_credential_not_active':
        return {
          title: 'This identity is not active',
          body: 'The credential has expired or been revoked. Renew your identity in the wallet.',
        }
      case 'unreachable':
        return { title: 'OneHuman is unreachable', body: error.message }
      default:
        return error.code.startsWith('proof_')
          ? {
              title: 'The proof did not check out',
              body: 'Nothing was recorded. Try again from this page.',
            }
          : { title: 'Something went wrong', body: error.message }
    }
  }
  return { title: 'Something went wrong', body: String((error as Error)?.message ?? error) }
}

export function Approve() {
  const { id = '' } = useParams()
  const [approval, setApproval] = useState<Approval | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [step, setStep] = useState<Step>('idle')
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    api.approval(id).then(setApproval, setLoadError)
  }, [id])

  const approve = useCallback(async () => {
    setError(null)
    try {
      setStep('preparing')
      const { request } = await api.request(id)
      setStep('wallet')
      const presentation = await requestProof(request)
      setStep('checking')
      setApproval(await api.submit(id, presentation))
      setStep('done')
    } catch (e) {
      setError(e)
      setStep('idle')
    }
  }, [id])

  useEffect(() => {
    document.title = approval
      ? `OneHuman: approve agent #${approval.agentTokenId}`
      : 'OneHuman: approve your agent'
  }, [approval])

  if (loadError) {
    const notFound =
      loadError instanceof ApiError &&
      (loadError.code === 'session_not_found' || loadError.status === 400)
    return (
      <main>
        <Masthead
          title={notFound ? 'This link isn’t valid.' : 'OneHuman is unreachable.'}
          lead={
            notFound
              ? 'Check that you copied the whole link from your agent, or ask it for a new one.'
              : 'Check your connection and reload the page.'
          }
        />
      </main>
    )
  }
  if (!approval) {
    return (
      <main aria-busy="true">
        <Masthead title="Loading the approval." />
        <div className="container screen">
          <div className="well skeleton" />
        </div>
      </main>
    )
  }

  const verified = approval.status === 'verified'
  const expired = approval.status === 'expired'
  const busy = step !== 'idle' && step !== 'done'
  const problem = error ? explain(error, approval) : null
  const platform = approval.platform.name
  // Vouching at setup: no platform asked yet, every platform gets its own code later.
  const setup = approval.kind === 'setup'

  return (
    <main>
      <Masthead
        title={
          verified
            ? 'Approved, once.'
            : setup
              ? 'Prove you’re a real person, once.'
              : `Agent #${approval.agentTokenId} asks you to vouch for it.`
        }
        lead={
          setup
            ? verified
              ? 'Your assistant gets the bigger trial on every platform that uses OneHuman, from its first sign-up. Go back to your chat and say you’re done: your assistant carries on where it left off.'
              : 'The last step. Your wallet proves your Concordium ID, and your assistant gets the bigger trial everywhere from then on.'
            : verified
              ? `Agent #${approval.agentTokenId} has the bigger trial on ${platform}. Other platforms using OneHuman upgrade it without asking you again.`
              : `It wants the bigger trial on ${platform}. Approve once with your Concordium wallet and other platforms upgrade it too.`
        }
      />
      <div className="container screen screen-grid">
        <article className="well panel" aria-label="Approval details">
          <dl className="fields">
            <div>
              <dt>Agent</dt>
              <dd>#{approval.agentTokenId} in the Concordium Agent Registry</dd>
            </div>
            {!setup && (
              <div>
                <dt>Platform</dt>
                <dd>
                  {platform} <span className="readout">{approval.platform.origin}</span>
                </dd>
              </div>
            )}
            <div>
              <dt>Prove with</dt>
              <dd>
                <span className="readout">{approval.ownerAccount}</span>
                <br />
                <small className="muted">
                  The account that owns this agent. Choose it in the wallet.
                </small>
              </dd>
            </div>
            <div>
              <dt>You share</dt>
              <dd>Your ID document number and issuer, with OneHuman only.</dd>
            </div>
            <div>
              <dt>{setup ? 'Platforms get' : `${platform} gets`}</dt>
              <dd>
                {setup
                  ? 'Each a code unique to it, the same each time. Never your name or document.'
                  : `A code unique to ${platform}, the same each time. Never your name or document.`}
              </dd>
            </div>
          </dl>

          {verified && (
            <div className="result" role="status">
              <span className="badge badge--good">Verified</span>
              <strong>
                {setup ? (
                  <>
                    Your assistant is <em>vouched for.</em>
                  </>
                ) : (
                  'Your agent picks this up on its next check.'
                )}
              </strong>
              <small className="muted">
                {setup
                  ? 'Go back to your chat and say you’re done. Your assistant carries on.'
                  : 'You can close this tab.'}
              </small>
            </div>
          )}

          {!verified && !expired && (
            <>
              <div className="actions">
                <button
                  className="btn btn--primary"
                  onClick={approve}
                  disabled={busy}
                  aria-busy={busy}
                >
                  {busy ? 'Working' : 'Approve in my wallet'}
                </button>
              </div>
              <ol className="progress" aria-label="Progress">
                {STEPS.map((s, i) => {
                  const current = STEPS.findIndex((x) => x.key === step)
                  const state =
                    current === -1 ? 'todo' : i < current ? 'done' : i === current ? 'now' : 'todo'
                  return (
                    <li
                      key={s.key}
                      className={state}
                      aria-current={state === 'now' ? 'step' : undefined}
                    >
                      <span className="mark" aria-hidden="true">
                        {state === 'done' ? '✓' : i + 1}
                      </span>
                      <span>
                        {s.label}
                        <br />
                        <small className="muted">{s.hint}</small>
                      </span>
                    </li>
                  )
                })}
              </ol>
            </>
          )}

          {expired && (
            <div className="notice error" role="alert">
              <strong>This link has expired</strong>
              Links last a day. Ask your agent for a fresh one; it gets one on its next check.
            </div>
          )}

          {problem && (
            <div className="notice error" role="alert">
              <strong>{problem.title}</strong>
              <span>
                {problem.body}{' '}
                {problem.install && (
                  <a href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer">
                    Get the Concordium Wallet
                  </a>
                )}
              </span>
            </div>
          )}
        </article>

        <aside className="screen-aside">
          <h2>What happens to your ID</h2>
          <p>
            Your wallet proves your identity with Concordium ID and shows the document number and
            issuer to OneHuman only. OneHuman turns them into a code for{' '}
            {setup ? 'each platform' : platform} and keeps a sealed code for you, never the
            document.
          </p>
          <p>
            The approval covers up to 10 new platforms a month, and ends if the agent changes owner.
          </p>
        </aside>
      </div>
    </main>
  )
}
