// The integration guide for AI platforms, built around the SDK.
import { useState } from 'react'
import { Link } from 'react-router'
import { Masthead } from '../components/Layout.tsx'
import './platforms.css'

const STEPS = [
  {
    title: 'Give every sign-up the small trial',
    body: 'Create the account first, as you do today. OneHuman never blocks a sign-up.',
    code: null,
  },
  {
    title: 'Let agents prove who they are',
    body: 'The agent signs a OneHuman challenge with the key its owner linked in the Agent Registry.',
    code: `const onehuman = createOneHumanClient({ baseUrl, apiKey, platformId })

app.post('/signup/challenge', () => onehuman.createChallenge())`,
  },
  {
    title: 'Open a session with the signed challenge',
    body: 'Already approved agents verify at once. Others get a link for their human.',
    code: `const session = await onehuman.openSession({ agentTokenId, challenge, signature })
if (session.status !== 'verified') account.approvalUrl = session.approvalUrl`,
  },
  {
    title: 'Allow one bigger trial per code',
    body: 'The identifier is this person’s code on your platform, and never their identity.',
    code: `if (bigTrialHolders.has(session.identifier)) refuse('already_claimed')
else upgrade(account, session.identifier)`,
  },
]

export function Platforms() {
  const [active, setActive] = useState(0)
  const step = STEPS[active]!
  return (
    <main>
      <Masthead
        title={
          <>
            Keep the generous trial. <em>Lose the farmers.</em>
          </>
        }
        lead="Four steps with the SDK. Your sign-up flow stays as it is."
      >
        <Link className="btn btn--primary" to="/docs/platform-quickstart">
          Platform quickstart
        </Link>
        <Link className="btn btn--secondary" to="/savings">
          Model your savings
        </Link>
      </Masthead>

      <section className="container section--s switcher" aria-label="Integration steps">
        <div className="tabs" role="tablist" aria-orientation="vertical">
          {STEPS.map((s, i) => (
            <button
              key={s.title}
              role="tab"
              id={`tab-${i}`}
              aria-selected={i === active}
              aria-controls="step-panel"
              tabIndex={i === active ? 0 : -1}
              className="tab"
              onClick={() => setActive(i)}
              onKeyDown={(e) => {
                const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : null
                if (next === null) return
                e.preventDefault()
                const n = (next + STEPS.length) % STEPS.length
                setActive(n)
                document.getElementById(`tab-${n}`)?.focus()
              }}
            >
              <span className="tab-n">{String(i + 1).padStart(2, '0')}</span>
              {s.title}
            </button>
          ))}
        </div>
        <div
          className="step-panel"
          role="tabpanel"
          id="step-panel"
          aria-labelledby={`tab-${active}`}
        >
          <p className="lead">{step.body}</p>
          {step.code ? (
            <pre className="code">
              <code>{step.code}</code>
            </pre>
          ) : (
            <p className="figure-value">
              $1<span className="unit">for every sign-up, before anything else</span>
            </p>
          )}
        </div>
      </section>

      <section className="container section split" aria-labelledby="rely">
        <div className="split-text">
          <h2 id="rely">What you can rely on.</h2>
          <p className="lead">And what OneHuman doesn’t stop.</p>
        </div>
        <dl className="well panel fields">
          <div>
            <dt>Impostors</dt>
            <dd>Only the agent’s registry-linked key opens a session.</dd>
          </div>
          <div>
            <dt>Repeat claims</dt>
            <dd>One person, one code on your platform.</dd>
          </div>
          <div>
            <dt>Privacy</dt>
            <dd>No names or documents. Codes differ per platform.</dd>
          </div>
          <div>
            <dt>Limits</dt>
            <dd>A bought ID still gets one bigger trial.</dd>
          </div>
        </dl>
      </section>
    </main>
  )
}
