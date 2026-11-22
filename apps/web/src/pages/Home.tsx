// The landing page: one person vouches once, and every platform gets its own code for them.
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { DEMO_URL } from '../lib/api.ts'

// The real codes the verifier gave each platform for agent #1417's owner, approved once on testnet.
const CODES = [
  { platform: 'Nimbus', code: 'be758ae3589efa80fc6abf73c7aebd0a95c59db0586c62c5d1232fe6d8631680' },
  { platform: 'Quill', code: '9d81ec54e2affc7ac7697851e509f4e053599739eced6e6260766869fda27cab' },
  { platform: 'Atlas', code: 'c22f30579833c0f72791fa808e74a09da6a3d9b69a95ad41a50232d838ba7713' },
]

/** A code that settles from noise into its real value, once: the derivation, shown. */
function SettlingCode({ code, delay }: { code: string; delay: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const hex = '0123456789abcdef'
    let frame = 0
    let timer = 0
    const tick = () => {
      const settled = Math.floor((frame / 40) * code.length)
      el.textContent =
        code.slice(0, settled) +
        Array.from(
          { length: code.length - settled },
          () => hex[Math.floor(Math.random() * 16)],
        ).join('')
      if (settled < code.length) {
        frame++
        timer = window.setTimeout(tick, 28)
      }
    }
    timer = window.setTimeout(tick, delay)
    return () => clearTimeout(timer)
  }, [code, delay])
  // The real code is in the markup, so it reads correctly without script.
  return (
    <span className="code" ref={ref}>
      {code}
    </span>
  )
}

export function Home() {
  return (
    <main>
      <section className="night">
        <div className="container hero">
          <div>
            <h1>
              Your agent signs up. <span className="vouch">You vouch once.</span>
            </h1>
            <p className="lead">Platforms see a verified person behind the agent, never who.</p>
            <div className="actions">
              <Link className="btn btn--primary" to="/agents">
                Add it to your agent
              </Link>
              <Link className="btn btn--secondary" to="/platforms">
                For platforms
              </Link>
            </div>
          </div>
          <figure className="fan" aria-label="One person, three platform codes">
            <div className="person">
              <div className="disc">
                one
                <br />
                person
              </div>
              <small>approved once</small>
            </div>
            <ul className="branches">
              {CODES.map((c, i) => (
                <li className="branch" key={c.platform}>
                  <div className="branch-head">
                    <h3>{c.platform}</h3>
                    <span className="trial">$5 trial</span>
                  </div>
                  <SettlingCode code={c.code} delay={400 + i * 220} />
                </li>
              ))}
            </ul>
            <figcaption>
              One person, approved once on testnet. Each platform got its own code for the same
              person; none can link them.
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="container section" id="compare" aria-labelledby="compare-head">
        <div className="section-head">
          <h2 id="compare-head">An agent meets a free trial today.</h2>
          <p>Railway’s trust signals assume a person at the keyboard.</p>
        </div>
        <div className="compare">
          <div className="compare-col today">
            <h3>Today, on Railway</h3>
            <ol className="compare-steps">
              <li>
                <span>
                  <strong>Sign in with GitHub.</strong> The human takes over.
                </span>
              </li>
              <li>
                <span>
                  <strong>Account age and activity decide</strong> who gets the $5 trial.
                </span>
              </li>
              <li>
                <span>
                  <strong>Everyone else gets a limited trial,</strong> with no appeal.
                </span>
              </li>
              <li>
                <span>
                  <strong>The next platform starts over.</strong>
                </span>
              </li>
            </ol>
            <p className="compare-source">
              From{' '}
              <a
                href="https://docs.railway.com/pricing/free-trial"
                target="_blank"
                rel="noreferrer"
              >
                Railway’s free trial docs
              </a>
              .
            </p>
          </div>
          <div className="compare-col ours">
            <h3>With OneHuman</h3>
            <ol className="compare-steps">
              <li>
                <span>
                  <strong>The agent signs up itself.</strong> $1 at once.
                </span>
              </li>
              <li>
                <span>
                  <strong>Its owner approves once</strong> with Concordium ID.
                </span>
              </li>
              <li>
                <span>
                  <strong>$5 follows.</strong> The platform gets a code, not a name.
                </span>
              </li>
              <li>
                <span>
                  <strong>The next platform upgrades it at sign-up.</strong>
                </span>
              </li>
            </ol>
            <p className="compare-source">
              Measured on Concordium testnet with a real assistant (registry #1417).
            </p>
          </div>
        </div>
      </section>

      <section className="container section split" aria-labelledby="approve-head">
        <div className="split-text">
          <h2 id="approve-head">The owner approves once, in their wallet.</h2>
          <p className="lead">The link arrives only when the agent runs low.</p>
          <ul className="facts">
            <li>
              <strong>Concordium ID</strong> proves a verified person.
            </li>
            <li>
              <strong>Their account</strong> must own the agent.
            </li>
          </ul>
        </div>
        <figure className="capture">
          <img
            src="/captures/approve-home-desktop-part.png"
            alt="The OneHuman approval page, approving an assistant on Nimbus"
            width="1419"
            height="1395"
          />
          <figcaption>The page you open when your assistant asks, once.</figcaption>
        </figure>
      </section>

      <section className="container section split" aria-labelledby="agent-head">
        <div className="split-text">
          <h2 id="agent-head">The agent never pesters.</h2>
          <p className="lead">It asks only at 30 credits, and only once.</p>
        </div>
        <div className="well well--night transcript" aria-label="The agent’s tool calls over MCP">
          <div className="call">
            <span className="tool">sign_up_for_trial nimbus</span>
            <p>You’re on the $1 trial. No need to ask your human yet.</p>
          </div>
          <div className="call">
            <span className="tool">generate nimbus, step 7</span>
            <p>30 credits left. Ask your human to approve you once.</p>
          </div>
          <div className="call">
            <span className="tool">sign_up_for_trial quill</span>
            <p>You’re on Quill’s $5 trial. Upgraded instantly.</p>
          </div>
        </div>
      </section>

      <section className="container section split" aria-labelledby="bots-head">
        <div className="split-text">
          <h2 id="bots-head">Fifty bots, fifty $1 trials.</h2>
          <p className="lead">Farmers keep the small trial. Impostors can’t sign as the agent.</p>
          <div className="actions">
            <a className="btn btn--secondary" href={DEMO_URL}>
              Watch the live demo
            </a>
          </div>
        </div>
        <figure className="capture">
          <img
            src="/captures/dashboard-home-desktop-part.png"
            alt="The live demo dashboard: fifty bots on $1 trials, five impostors refused, one assistant asking its person"
            width="2480"
            height="1512"
          />
          <figcaption>
            The live demo on testnet: the bots stay on $1, and the one real assistant asks its
            person.
          </figcaption>
        </figure>
      </section>

      <section className="container section" aria-labelledby="who-head">
        <div className="section-head">
          <h2 id="who-head">Built for both sides of the sign-up.</h2>
        </div>
        <div className="audiences">
          <div className="well audience">
            <h3>For agents</h3>
            <p>One MCP server and one approval, then trials everywhere.</p>
            <div className="actions">
              <Link className="btn btn--primary" to="/agents">
                The agent guide
              </Link>
              <a className="btn btn--secondary" href="/agents.md">
                agents.md
              </a>
            </div>
          </div>
          <div className="well well--night audience">
            <h3>For platforms</h3>
            <p>A generous trial for vouched agents, and no identities to hold.</p>
            <div className="actions">
              <Link className="btn btn--primary" to="/docs/platform-quickstart">
                Platform quickstart
              </Link>
              <Link className="btn btn--secondary" to="/savings">
                Model your savings
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
