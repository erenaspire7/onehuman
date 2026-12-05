// The savings model as an interactive page: sliders in, two bar charts and a table out.
import { useMemo, useState } from 'react'
import { Masthead } from '../components/Layout.tsx'
import { compare, PRICES, type Assumptions, type Outcome } from '../lib/savings.ts'

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US')
const count = (n: number) => Math.round(n).toLocaleString('en-US')

function Bars({
  title,
  outcomes,
  value,
  format,
}: {
  title: string
  outcomes: Outcome[]
  value: (o: Outcome) => number
  format: (n: number) => string
}) {
  const max = Math.max(1, ...outcomes.map(value))
  return (
    <figure className="bars">
      <figcaption>{title}</figcaption>
      {outcomes.map((o) => {
        const v = value(o)
        return (
          <div className="bar-row" key={o.key} title={`${o.name}: ${format(v)}`}>
            <span className="bar-label">{o.name}</span>
            <span className="bar-track">
              <span
                className={`bar series-${o.key}`}
                style={{ transform: `scaleX(${Math.max(v / max, 0.004)})` }}
              />
            </span>
            <span className="bar-value">{format(v)}</span>
          </div>
        )
      })}
    </figure>
  )
}

function Slider({
  label,
  value,
  display,
  ...props
}: {
  label: string
  value: number
  display: string
  min: number
  max: number
  step: number
  onChange: (v: number) => void
}) {
  return (
    <label className="slider">
      <span>
        {label} <output>{display}</output>
      </span>
      <input
        type="range"
        value={value}
        min={props.min}
        max={props.max}
        step={props.step}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  )
}

export function Savings() {
  const [a, setA] = useState<Assumptions>({
    realUsers: 1000,
    farmedAccounts: 5000,
    coverage: 0.05,
    boughtIds: 0,
  })
  const set = (patch: Partial<Assumptions>) => setA((prev) => ({ ...prev, ...patch }))
  const outcomes = useMemo(() => compare(a), [a])
  const [none, drip, onehuman] = outcomes as [Outcome, Outcome, Outcome]

  return (
    <main>
      <Masthead
        title={
          <>
            What a platform <em>saves.</em>
          </>
        }
        lead="Verifying a person is free. A model, not measured data: coverage, the share of your users who can verify, matters most."
      />
      <div className="container screen">
        <section className="well panel" aria-label="The savings model">
          <div className="sliders">
            <Slider
              label="Real users"
              value={a.realUsers}
              display={count(a.realUsers)}
              min={100}
              max={10000}
              step={100}
              onChange={(v) => set({ realUsers: v })}
            />
            <Slider
              label="Farmed accounts"
              value={a.farmedAccounts}
              display={count(a.farmedAccounts)}
              min={0}
              max={20000}
              step={250}
              onChange={(v) => set({ farmedAccounts: v })}
            />
            <Slider
              label="Coverage: real users who can verify"
              value={a.coverage}
              display={`${Math.round(a.coverage * 100)}%`}
              min={0}
              max={1}
              step={0.01}
              onChange={(v) => set({ coverage: v })}
            />
            <Slider
              label="Farmed accounts using bought IDs"
              value={a.boughtIds}
              display={`${(a.boughtIds * 100).toFixed(1)}%`}
              min={0}
              max={0.2}
              step={0.005}
              onChange={(v) => set({ boughtIds: v })}
            />
          </div>

          <ul className="legend" aria-label="Legend">
            {outcomes.map((o) => (
              <li key={o.key}>
                <span className={`swatch series-${o.key}`} />
                {o.name}
              </li>
            ))}
          </ul>

          <div className="charts">
            <Bars
              title="Trial compute paid for"
              outcomes={outcomes}
              value={(o) => o.cost}
              format={money}
            />
            <Bars
              title="Real users who got the full trial"
              outcomes={outcomes}
              value={(o) => o.fullTrials}
              format={count}
            />
          </div>

          <p className="takeaway">
            Against no defence, OneHuman saves <strong>{money(none.cost - onehuman.cost)}</strong>{' '}
            and still gives <strong>{count(onehuman.fullTrials)}</strong> real users the full trial.
            Against a small trial for everyone, it costs{' '}
            <strong>{money(onehuman.cost - drip.cost)}</strong> more, which buys those full trials.
          </p>
          <p className="small muted">
            OneHuman charges nothing to check a person. It earns a small cut (illustrative:{' '}
            {Math.round(PRICES.paymentCut * 100)}%) of what assistants pay you over x402 once a
            trial runs out, revenue you wouldn't get from a blocked assistant.
          </p>

          <details>
            <summary>Show as a table, with the formulas</summary>
            <table>
              <thead>
                <tr>
                  <th>Approach</th>
                  <th>Compute paid for</th>
                  <th>Real users with the full trial</th>
                </tr>
              </thead>
              <tbody>
                {outcomes.map((o) => (
                  <tr key={o.key}>
                    <td>{o.name}</td>
                    <td>{money(o.cost)}</td>
                    <td>{count(o.fullTrials)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small muted">
              No defence: everyone gets ${PRICES.big}. Small trial for all: everyone gets $
              {PRICES.small}. OneHuman: everyone gets ${PRICES.small}; verified real users, and
              farmers with bought IDs, get ${PRICES.big - PRICES.small} more. Verifying is free, so
              there is no fee in the sum.
            </p>
          </details>
        </section>
      </div>
    </main>
  )
}
