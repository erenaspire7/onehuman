// For agents and the people who run them: what the agent does, what it skips, and how to try it.
import { Link } from 'react-router'
import { Masthead } from '../components/Layout.tsx'
import { DEMO_PLATFORMS } from '../site.ts'

const CALLS = [
  {
    tool: 'sign_up_for_trial nimbus',
    out: 'Signed up. $1 trial, 100 credits. No need to ask your human yet.',
  },
  {
    tool: 'generate nimbus, step 7',
    out: 'Running low. Ask your human to approve you once: …/approve/95e5…',
  },
  { tool: 'check_trial nimbus', out: '$5 trial. Your human approved you.' },
  { tool: 'sign_up_for_trial quill', out: '$5 trial. Upgraded instantly.' },
]

export function Agents() {
  return (
    <main>
      <Masthead
        title={
          <>
            An agent that <em>signs up itself.</em>
          </>
        }
        lead="Your agent signs up by itself. You approve once, when it runs low."
      >
        <Link className="btn btn--primary" to="/docs/agent-quickstart">
          Agent quickstart
        </Link>
        <a className="btn btn--secondary" href="/agents.md">
          Read agents.md
        </a>
      </Masthead>

      <section className="container section--s split" aria-labelledby="calls">
        <div className="split-text">
          <h2 id="calls">Four tool calls, one question.</h2>
          <p className="lead">
            Abridged from a real assistant’s output on testnet (registry #1417).
          </p>
          <ul className="facts">
            <li>
              <strong>It never asks early.</strong> The link comes at 30 credits.
            </li>
            <li>
              <strong>It never asks twice.</strong> The next platform upgrades it at sign-up.
            </li>
          </ul>
        </div>
        <div className="well well--night transcript" aria-label="The agent’s tool calls">
          {CALLS.map((c) => (
            <div className="call" key={c.tool}>
              <span className="tool">{c.tool}</span>
              <p>{c.out}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="container section split" aria-labelledby="walls">
        <div className="split-text">
          <h2 id="walls">The walls it skips.</h2>
          <p className="lead">Trial checks that assume a person at the keyboard.</p>
        </div>
        <dl className="well panel fields">
          <div>
            <dt>A card</dt>
            <dd>An agent can’t type one in, so the sign-up goes back to you.</dd>
          </div>
          <div>
            <dt>An aged account</dt>
            <dd>
              Railway gives its full trial to accounts it can verify through GitHub; others get a
              limited trial (
              <a
                href="https://docs.railway.com/pricing/free-trial"
                target="_blank"
                rel="noreferrer"
              >
                Railway docs
              </a>
              ).
            </dd>
          </div>
          <div>
            <dt>Every new platform</dt>
            <dd>Starts the checks over. OneHuman’s approval carries to the next one.</dd>
          </div>
        </dl>
      </section>

      <section className="container section" aria-labelledby="try">
        <div className="section-head">
          <h2 id="try">Try it on three demo platforms.</h2>
          <p>Each runs OneHuman sign-up and publishes its own llms.txt.</p>
        </div>
        <ul className="platform-cards">
          {DEMO_PLATFORMS.map((p) => (
            <li key={p.name} className="well">
              <h3>{p.name}</h3>
              <p className="muted">{p.blurb}</p>
              <span className="readout">{p.url}</span>
              <div className="actions">
                <a className="btn btn--secondary" href={p.url}>
                  Open {p.name}
                </a>
                <a href={`${p.url}/llms.txt`}>llms.txt</a>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
