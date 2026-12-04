// My assistant: the person who vouched signs in with their wallet and sees what their assistants
// did: whether they vouched, where each signed up, its trials and credits. One button pauses an
// assistant everywhere: its approval is withdrawn and its connector stops signing up.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Masthead } from '../components/Layout.tsx'
import { owner, shortAccount, type Assistant } from '../lib/api.ts'
import { signInMessage, WalletError, WALLET_INSTALL_URL } from '../lib/wallet.ts'

const SAVED = 'onehuman.owner'

// Kept for this tab only, so a refresh doesn't ask the wallet again.
const saved = (): { token: string; account: string } | null => {
  try {
    return JSON.parse(sessionStorage.getItem(SAVED) ?? 'null')
  } catch {
    return null
  }
}

const when = (at: number) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const TRIAL = { small: '$1 trial', big: '$5 trial' } as const

function AssistantCard({
  assistant,
  onPause,
  onResume,
  busy,
}: {
  assistant: Assistant
  onPause: () => void
  onResume: () => void
  busy: boolean
}) {
  const a = assistant
  const platforms = new Map<string, { trial?: string; credits?: number | null; at?: number }>()
  for (const s of a.signUps) platforms.set(s.platform.name, { at: s.at })
  for (const t of a.trials)
    platforms.set(t.platform, {
      ...platforms.get(t.platform),
      trial: t.trial ? TRIAL[t.trial] : undefined,
      credits: t.credits,
    })

  return (
    <article className="well panel assistant" aria-label={`Agent ${a.agentTokenId}`}>
      <header className="assistant-head">
        <div>
          <h2>Agent #{a.agentTokenId}</h2>
          <p className="muted small">
            {a.hosted ? 'Hosted connector (ChatGPT or the Claude app)' : 'Runs on its own key'}
          </p>
        </div>
        <div className="badges">
          {a.paused ? (
            <span className="badge badge--bad">paused</span>
          ) : a.vouched ? (
            <span className="badge badge--good">vouched</span>
          ) : (
            <span className="badge">not vouched</span>
          )}
        </div>
      </header>

      {a.vouched && a.vouchedAt && (
        <p className="small">You vouched for it on {when(a.vouchedAt)}.</p>
      )}

      {platforms.size > 0 ? (
        <table>
          <thead>
            <tr>
              <th>Platform</th>
              <th>Trial</th>
              <th>Credits</th>
              <th>Signed up</th>
            </tr>
          </thead>
          <tbody>
            {[...platforms.entries()].map(([name, p]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{p.trial ?? '—'}</td>
                <td className="num">{p.credits ?? '—'}</td>
                <td>{p.at ? when(p.at) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted small">It hasn’t signed up anywhere yet.</p>
      )}

      <div className="actions">
        {a.paused ? (
          <>
            <button className="btn btn--primary" onClick={onResume} disabled={busy}>
              Resume
            </button>
            {a.setupUrl && (
              <a className="btn btn--secondary" href={a.setupUrl}>
                Vouch again
              </a>
            )}
          </>
        ) : (
          <button className="btn btn--secondary" onClick={onPause} disabled={busy}>
            Pause everywhere
          </button>
        )}
        {!a.vouched && !a.paused && a.setupUrl && (
          <a className="btn btn--primary" href={a.setupUrl}>
            Vouch for it
          </a>
        )}
      </div>
    </article>
  )
}

export function MyAssistant() {
  const [session, setSession] = useState(saved)
  const [assistants, setAssistants] = useState<Assistant[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [needsWallet, setNeedsWallet] = useState(false)

  const load = useCallback(async (token: string) => {
    try {
      setAssistants((await owner.assistants(token)).assistants)
    } catch (e) {
      // An expired session: sign in again.
      setSession(null)
      setAssistants(null)
      try {
        sessionStorage.removeItem(SAVED)
      } catch {
        // Nothing saved.
      }
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    if (session) void load(session.token)
  }, [session, load])

  const signIn = async () => {
    setBusy('sign-in')
    setError(null)
    setNeedsWallet(false)
    try {
      const signed = await signInMessage(
        async (account) => (await owner.challenge(account)).message,
      )
      const next = await owner.session(signed.message, signed.signature)
      try {
        sessionStorage.setItem(SAVED, JSON.stringify(next))
      } catch {
        // Not saved; this visit still works.
      }
      setSession(next)
    } catch (e) {
      if (e instanceof WalletError && e.code === 'no_wallet') setNeedsWallet(true)
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const act = async (id: string, action: 'pause' | 'resume') => {
    if (!session) return
    setBusy(id)
    setError(null)
    try {
      await owner[action](session.token, id)
      await load(session.token)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <main>
      <Masthead
        title="My assistant."
        lead={
          session
            ? `Signed in as ${shortAccount(session.account)}. What your assistants did, and an off switch.`
            : 'Sign in with your Concordium Wallet to see what your assistant signed up for, and pause it anywhere.'
        }
      >
        {!session && (
          <button className="btn btn--primary" onClick={signIn} disabled={busy !== null}>
            {busy === 'sign-in' ? 'Waiting for wallet' : 'Sign in with wallet'}
          </button>
        )}
      </Masthead>
      <div className="container screen">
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
        {session && !assistants && !error && <div className="well skeleton" aria-busy="true" />}
        {assistants && assistants.length === 0 && (
          <div className="well panel">
            <p>
              This account has no assistants yet. <Link to="/connect">Add OneHuman to yours</Link>.
            </p>
          </div>
        )}
        {assistants && assistants.length > 0 && (
          <div className="assistants">
            {assistants.map((a) => (
              <AssistantCard
                key={a.agentTokenId}
                assistant={a}
                busy={busy !== null}
                onPause={() => act(a.agentTokenId, 'pause')}
                onResume={() => act(a.agentTokenId, 'resume')}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
