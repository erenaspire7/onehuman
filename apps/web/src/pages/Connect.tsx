// For everyone else: add OneHuman to ChatGPT or the Claude app with a private connector link.
// OneHuman holds the assistant's key, so there is nothing to install.
import { useState } from 'react'
import { Masthead } from '../components/Layout.tsx'
import { api } from '../lib/api.ts'

const SAVED = 'onehuman.connector'

// A convenience only: the link is shown again on this browser, and nowhere else.
const remembered = () => {
  try {
    return localStorage.getItem(SAVED)
  } catch {
    return null
  }
}

const APPS = [
  {
    name: 'The Claude app',
    steps: [
      'Open Settings, then Connectors.',
      'Choose Add custom connector, and paste your link.',
      'In Capabilities, set Connectors in new chats to “At the start of every chat”, then start a new chat.',
    ],
  },
  {
    name: 'ChatGPT',
    steps: [
      'Open Plugins, then Add, then Add custom MCP server.',
      'Name it OneHuman and paste your link under Connection.',
      'Set Authentication to No authentication, accept the notice, and create it.',
    ],
  },
]

export function Connect() {
  const [url, setUrl] = useState<string | null>(remembered)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const { url } = await api.createConnector()
      setUrl(url)
      try {
        localStorage.setItem(SAVED, url)
      } catch {
        // Not saved; the page still shows the link.
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!url) return
    await navigator.clipboard.writeText(url).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <main>
      <Masthead
        title={
          <>
            Add OneHuman to <em>your assistant.</em>
          </>
        }
        lead="ChatGPT or the Claude app can then sign up for AI trials for you. You vouch once, from your Concordium Wallet."
      />
      <div className="container screen screen-grid">
        <article className="well panel" aria-label="Your connector link">
          {url ? (
            <div className="result" role="status">
              <span className="readout live">your connector link</span>
              <code className="connector-url">{url}</code>
              <div className="actions">
                <button className="btn btn--primary" onClick={copy}>
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              </div>
              <small className="muted">
                Keep it private: anyone with it can use your assistant’s trials.
              </small>
            </div>
          ) : (
            <ol className="steps-list">
              <li>
                <div>
                  <strong>Get your private link</strong>
                  <p>One link per person. OneHuman keeps your assistant’s key behind it.</p>
                </div>
                <button
                  className="btn btn--primary"
                  onClick={create}
                  disabled={busy}
                  aria-busy={busy}
                >
                  {busy ? 'Making your link' : 'Get my link'}
                </button>
              </li>
            </ol>
          )}
          {error && (
            <div className="notice error" role="alert">
              <strong>That didn’t go through</strong>
              <span>{error}</span>
            </div>
          )}

          {APPS.map((app) => (
            <section key={app.name} className="connect-app" aria-label={app.name}>
              <h2>{app.name}</h2>
              <ol>
                {app.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          ))}
        </article>

        <aside className="screen-aside">
          <h2>Then just ask</h2>
          <p>
            “Sign me up for Nimbus and draft my launch post.” The first time, your assistant hands
            you a link to vouch for it: about a minute in your Concordium Wallet, with no fees to
            pay.
          </p>
          <p>
            After that, every platform that uses OneHuman gives it the bigger trial from its first
            sign-up. It never needs to ask you again.
          </p>
        </aside>
      </div>
    </main>
  )
}
