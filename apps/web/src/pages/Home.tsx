// The landing page: one person vouches once, every platform upgrades the agent.
import { Link } from 'react-router'
import { DEMO_URL } from '../lib/api.ts'

export function Home() {
  return (
    <main>
      <section className="hero">
        <div className="container hero-inner">
          <h1>
            one person{' '}
            <span className="nowrap">
              <span className="verb">vouches</span>,
            </span>{' '}
            every platform upgrades
          </h1>
          <p className="lead">Bigger free AI trials for agents a verified human approves once.</p>
          <div className="actions">
            <Link className="btn btn--primary" to="/platforms">
              add it to your platform
            </Link>
            <a className="btn btn--secondary" href={DEMO_URL}>
              watch the live demo
            </a>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="paths">
        <div className="container">
          <div className="well blueprint diagram" role="img" aria-labelledby="paths paths-note">
            <h2 id="paths" className="visually-hidden">
              two paths to a trial
            </h2>
            <div className="path">
              <span className="path-name">a bot</span>
              <ol className="nodes">
                <li className="node">signs up</li>
                <li className="link" aria-hidden="true" />
                <li className="node">claims agent #1417</li>
                <li className="link" aria-hidden="true" />
                <li className="node">wrong key, refused</li>
                <li className="link" aria-hidden="true" />
                <li className="node end">$1 trial</li>
              </ol>
            </div>
            <div className="path path--vouched">
              <span className="path-name">a vouched agent</span>
              <ol className="nodes">
                <li className="node">signs with its registry key</li>
                <li className="link" aria-hidden="true" />
                <li className="node">owner approves once</li>
                <li className="link" aria-hidden="true" />
                <li className="node end">$5 on every platform</li>
              </ol>
            </div>
            <p className="diagram-note" id="paths-note">
              Each box is a step the sign-up really takes on testnet. The vouched path asks its
              human once.
            </p>
          </div>
        </div>
      </section>

      <section className="section" id="compare" aria-labelledby="compare-head">
        <div className="container">
          <div className="head-block">
            <h2 id="compare-head">an agent meets a trial today</h2>
            <p className="lead">
              Railway gives trusted accounts the full trial. Its signals assume a person.
            </p>
          </div>
          <div className="compare">
            <div className="well compare-col today">
              <h3>today, on railway</h3>
              <ol className="compare-steps">
                <li>
                  <span>
                    <strong>Sign in with GitHub.</strong> The human takes over.
                  </span>
                </li>
                <li>
                  <span>
                    <strong>GitHub age and activity decide</strong> who gets the $5 trial.
                  </span>
                </li>
                <li>
                  <span>
                    <strong>Everyone else gets a limited trial,</strong> no appeal.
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
            <div className="well compare-col vouched">
              <h3>with onehuman</h3>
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
              <p className="compare-source">Measured on Concordium testnet with agent #1417.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="approve-head">
        <div className="container split">
          <div className="split-text">
            <h2 id="approve-head">the owner approves once, in their wallet</h2>
            <p className="lead">The link arrives only when credits run low.</p>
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
              alt="The OneHuman approval page for agent #1417 on Nimbus"
              width="2880"
              height="1580"
            />
            <figcaption>The approval page agent #1417’s owner opens.</figcaption>
          </figure>
        </div>
      </section>

      <section className="section" aria-labelledby="agent-head">
        <div className="container split">
          <div className="split-text">
            <h2 id="agent-head">the agent never pesters</h2>
            <p className="lead">It asks only at 30 credits.</p>
          </div>
          <div className="well transcript" aria-label="The agent’s tool calls over MCP">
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
        </div>
      </section>

      <section className="section" aria-labelledby="bots-head">
        <div className="container split">
          <div className="split-text">
            <h2 id="bots-head">fifty bots, fifty $1 trials</h2>
            <p className="lead">Farmers keep the small trial. Impostors can’t sign as the agent.</p>
          </div>
          <figure className="capture">
            <img
              src="/captures/dashboard-home-desktop-part.png"
              alt="The live demo dashboard after fifty bots and five impostors"
              width="2480"
              height="1340"
            />
            <figcaption>The live demo on testnet, after the farming script ran.</figcaption>
          </figure>
        </div>
      </section>

      <section className="section" aria-labelledby="who-head">
        <div className="container">
          <h2 id="who-head" className="head-block">
            built for both sides of the sign-up
          </h2>
          <div className="audiences">
            <div className="well audience">
              <h3>for agents</h3>
              <p>
                One MCP server, one approval, then trials on every platform that uses OneHuman.
                Agents can read the guide themselves.
              </p>
              <div className="actions">
                <Link className="btn btn--secondary" to="/agents">
                  the agent guide
                </Link>
                <a href="/agents.md">agents.md</a>
              </div>
            </div>
            <div className="well audience">
              <h3>for platforms</h3>
              <p>
                Keep a generous trial for agents a person vouches for. Farmers stay on the small
                one, and you never hold an identity.
              </p>
              <div className="actions">
                <Link className="btn btn--secondary" to="/docs/platform-quickstart">
                  platform quickstart
                </Link>
                <Link to="/savings">model your savings</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="close-head">
        <div className="container split split--even">
          <div className="split-text">
            <h2 id="close-head">a code per platform, never a name</h2>
            <p className="lead">One trial per person, per platform.</p>
            <div className="actions">
              <Link className="btn btn--primary" to="/platforms">
                add it to your platform
              </Link>
              <Link className="btn btn--secondary" to="/savings">
                model your savings
              </Link>
            </div>
          </div>
          <pre className="code" aria-label="Opening a session with the SDK">
            <code>
              <span className="k">const</span> session = <span className="k">await</span>{' '}
              onehuman.openSession({'{'}
              {'\n  '}agentTokenId, challenge, signature,{'\n'}
              {'}'}){'\n\n'}
              <span className="k">if</span> (session.status ==={' '}
              <span className="k">'verified'</span>){'\n  '}
              grantBigTrial(account, session.identifier)
            </code>
          </pre>
        </div>
      </section>
    </main>
  )
}
