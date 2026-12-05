// My assistant: the person who vouched signs in with their wallet and sees what their assistants
// did: whether they vouched, where each signed up, its trials and credits. One button pauses an
// assistant everywhere: its approval is withdrawn and its connector stops signing up.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Masthead } from '../components/Layout.tsx'
import { owner, shortAccount, type Assistant } from '../lib/api.ts'
import { sendCcd, signInMessage, WalletError, WALLET_INSTALL_URL } from '../lib/wallet.ts'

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
const EXPLORER = 'https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash='
const ccd = (micro: number) =>
  `${(micro / 1_000_000).toLocaleString('en', { maximumFractionDigits: 6 })} CCD`

/** What the assistant may spend on more credits once a trial runs out, paid over x402. */
function BudgetPanel({
  budget,
  canFund,
  busy,
  onCap,
  onFund,
}: {
  budget: NonNullable<Assistant['budget']>
  canFund: boolean
  busy: boolean
  onCap: (ccd: number) => void
  onFund: (ccd: number) => void
}) {
  const [cap, setCap] = useState(String(budget.capMicro / 1_000_000 || 2))
  const [fund, setFund] = useState('2')
  return (
    <section className="budget" aria-label="Spending budget">
      <h3>Spending budget</h3>
      <dl className="budget-figures">
        <div>
          <dt>Balance</dt>
          <dd>{ccd(budget.balanceMicro)}</dd>
        </div>
        <div>
          <dt>Monthly cap</dt>
          <dd>{budget.capMicro ? ccd(budget.capMicro) : 'not set'}</dd>
        </div>
        <div>
          <dt>Spent this month</dt>
          <dd>{ccd(budget.spentThisMonthMicro)}</dd>
        </div>
      </dl>
      <p className="muted small">
        By setting a cap, you let your assistant buy more credits without asking you each time: 100
        credits for 0.5 CCD when a trial runs out, never more than your cap in a month. It tells you
        in the chat whenever it pays, and every payment is listed here with its receipt.
      </p>
      <div className="budget-forms">
        <label>
          Cap (CCD a month)
          <input value={cap} onChange={(e) => setCap(e.target.value)} inputMode="decimal" />
        </label>
        <button className="btn btn--secondary" disabled={busy} onClick={() => onCap(Number(cap))}>
          Set cap
        </button>
        {canFund && (
          <>
            <label>
              Add (CCD)
              <input value={fund} onChange={(e) => setFund(e.target.value)} inputMode="decimal" />
            </label>
            <button
              className="btn btn--primary"
              disabled={busy}
              onClick={() => onFund(Number(fund))}
            >
              Add from wallet
            </button>
          </>
        )}
      </div>
      {budget.payments.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Paid</th>
              <th>Platform</th>
              <th>Credits</th>
              <th>Amount</th>
              <th>Receipt</th>
            </tr>
          </thead>
          <tbody>
            {budget.payments.map((p) => (
              <tr key={p.transaction}>
                <td>{when(p.at)}</td>
                <td>{p.platform}</td>
                <td className="num">{p.credits}</td>
                <td>{ccd(p.micro)}</td>
                <td>
                  <a href={EXPLORER + p.transaction} target="_blank" rel="noreferrer">
                    View ↗
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function AssistantCard({
  assistant,
  onPause,
  onResume,
  onCap,
  onFund,
  canFund,
  busy,
}: {
  assistant: Assistant
  onPause: () => void
  onResume: () => void
  onCap: (ccd: number) => void
  onFund: (ccd: number) => void
  canFund: boolean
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
            {a.hosted
              ? 'Your assistant in ChatGPT or the Claude app'
              : 'Runs on your computer, in Claude Code or Codex'}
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

      {a.budget && (
        <BudgetPanel
          budget={a.budget}
          canFund={canFund}
          busy={busy}
          onCap={onCap}
          onFund={onFund}
        />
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
  const [budgetAccount, setBudgetAccount] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [needsWallet, setNeedsWallet] = useState(false)

  const load = useCallback(async (token: string) => {
    try {
      const result = await owner.assistants(token)
      setAssistants(result.assistants)
      setBudgetAccount(result.budgetAccount)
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

  const run = async (id: string, work: (token: string) => Promise<unknown>) => {
    if (!session) return
    setBusy(id)
    setError(null)
    try {
      await work(session.token)
      await load(session.token)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const fund = (id: string, amount: number) =>
    run(id, async (token) => {
      if (!session || !budgetAccount || !(amount > 0)) return
      const hash = await sendCcd(
        session.account,
        budgetAccount,
        BigInt(Math.round(amount * 1_000_000)),
      )
      await owner.deposit(token, id, hash)
    })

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
        title={
          <>
            My <em>assistant.</em>
          </>
        }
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
                onCap={(capCcd) =>
                  run(a.agentTokenId, (t) => owner.setCap(t, a.agentTokenId, capCcd))
                }
                onFund={(amount) => fund(a.agentTokenId, amount)}
                canFund={Boolean(budgetAccount)}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
