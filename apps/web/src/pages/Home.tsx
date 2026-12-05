// The landing page: one person vouches once, and every platform gets its own code for them.
import { type CSSProperties, useEffect, useRef } from 'react'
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
            <p className="label rise">Built on Concordium · Live on testnet</p>
            <h1 className="rise" style={{ '--i': 1 } as CSSProperties}>
              Your assistant signs up. <em>You vouch once.</em>
            </h1>
            <p className="lead rise" style={{ '--i': 2 } as CSSProperties}>
              ChatGPT or Claude gets the bigger free trial on AI platforms. They see a verified
              person behind it, never who.
            </p>
            <div className="actions rise" style={{ '--i': 3 } as CSSProperties}>
              <Link className="btn btn--primary" to="/connect">
                Add to your assistant
              </Link>
              <Link className="btn btn--secondary" to="/platforms">
                For platforms
              </Link>
            </div>
          </div>
          <figure
            className="fan rise"
            style={{ '--i': 2 } as CSSProperties}
            aria-label="One person, three platform codes"
          >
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
          <h2 id="compare-head">
            Your assistant meets a free trial <em>today.</em>
          </h2>
          <p>Sign-up walls assume a person at the keyboard, so your assistant gets stuck.</p>
        </div>
        <div className="compare">
          <div className="compare-col today">
            <h3>Today, on Railway</h3>
            <ol className="compare-steps">
              <li>
                <span>
                  <strong>Sign in with GitHub, or add a card.</strong> You take over.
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
                  <strong>You vouch once,</strong> with Concordium ID. No fees to pay.
                </span>
              </li>
              <li>
                <span>
                  <strong>Your assistant signs up itself,</strong> on the $5 trial from the start.
                </span>
              </li>
              <li>
                <span>
                  <strong>Every platform gets a code,</strong> never your name.
                </span>
              </li>
              <li>
                <span>
                  <strong>Trial run out?</strong> It pays over x402, within the cap you set.
                </span>
              </li>
            </ol>
            <p className="compare-source">
              Running on Concordium testnet, with the Claude app as the assistant.
            </p>
          </div>
        </div>
      </section>

      <section className="container section split" aria-labelledby="approve-head">
        <div className="split-text">
          <h2 id="approve-head">
            You vouch <em>once,</em> in your wallet.
          </h2>
          <p className="lead">
            The first time your assistant signs up, it hands you one link. About a minute, then
            never again.
          </p>
          <ul className="facts">
            <li>
              <strong>The Agent Registry</strong> records your assistant as yours. OneHuman pays the
              fees.
            </li>
            <li>
              <strong>Concordium ID</strong> proves a verified person, to OneHuman only.
            </li>
          </ul>
        </div>
        <figure className="capture">
          <img
            src="/captures/approve-home-desktop-part.png"
            alt="The OneHuman approval page, approving an assistant on Nimbus"
            width="1214"
            height="1508"
          />
          <figcaption>
            The proof step: your document stays with OneHuman, never a platform.
          </figcaption>
        </figure>
      </section>

      <section className="container section split" aria-labelledby="agent-head">
        <div className="split-text">
          <h2 id="agent-head">
            It never asks again, and <em>never overspends.</em>
          </h2>
          <p className="lead">
            After you vouch, it signs up on its own. When a trial runs out, it pays for more, only
            within the budget you set.
          </p>
        </div>
        <div className="well well--night transcript" aria-label="Your assistant’s tool calls">
          <div className="call">
            <span className="tool">sign_up_for_trial nimbus</span>
            <p>You’re on Nimbus’s $5 trial. Your person already vouched for you.</p>
          </div>
          <div className="call">
            <span className="tool">generate nimbus, step 51</span>
            <p>
              Your trial ran out, so you bought 100 more credits for 0.5 CCD from your person’s
              budget. Paid on Concordium over x402.
            </p>
          </div>
          <div className="call">
            <span className="tool">sign_up_for_trial quill</span>
            <p>You’re on Quill’s $5 trial, instantly.</p>
          </div>
        </div>
      </section>

      <section className="container section split" aria-labelledby="charge-head">
        <div className="split-text">
          <h2 id="charge-head">
            You stay <em>in charge.</em>
          </h2>
          <p className="lead">
            Sign in with your wallet to see everything your assistant did, and switch it off.
          </p>
          <ul className="facts">
            <li>
              <strong>Every sign-up,</strong> with its trial and credits.
            </li>
            <li>
              <strong>Every payment,</strong> linked to its transaction on Concordium.
            </li>
            <li>
              <strong>One button</strong> pauses it on every platform.
            </li>
          </ul>
          <div className="actions">
            <Link className="btn btn--secondary" to="/assistant">
              My assistant
            </Link>
          </div>
        </div>
        <div className="well panel" aria-label="What My assistant shows">
          <dl className="fields">
            <div>
              <dt>Assistant</dt>
              <dd>Your Claude, vouched for</dd>
            </div>
            <div>
              <dt>Nimbus</dt>
              <dd>
                $5 trial <span className="readout live">320 credits</span>
              </dd>
            </div>
            <div>
              <dt>Quill</dt>
              <dd>
                $5 trial <span className="readout live">500 credits</span>
              </dd>
            </div>
            <div>
              <dt>Budget</dt>
              <dd>
                <span className="readout live">1.5 CCD</span> left · cap 1 CCD a month
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="container section split" aria-labelledby="bots-head">
        <div className="split-text">
          <h2 id="bots-head">
            Fifty bots, <em>fifty $1 trials.</em>
          </h2>
          <p className="lead">
            Farmers keep the small trial. Impostors can’t sign up as your assistant.
          </p>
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
          <h2 id="who-head">
            Built for <em>both sides</em> of the sign-up.
          </h2>
        </div>
        <div className="audiences">
          <div className="well audience">
            <h3>For people</h3>
            <p>
              One link in ChatGPT or the Claude app, one minute in your wallet, then trials
              everywhere. Developers can run it in Claude Code or Codex.
            </p>
            <div className="actions">
              <Link className="btn btn--primary" to="/connect">
                Add to your assistant
              </Link>
              <Link className="btn btn--secondary" to="/agents">
                For developers
              </Link>
            </div>
          </div>
          <div className="well well--night audience">
            <h3>For platforms</h3>
            <p>
              A generous trial for assistants a person vouched for, paid top-ups over x402, and no
              identities to hold.
            </p>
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
