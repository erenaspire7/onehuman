import type { CSSProperties, ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { DEMO_URL } from '../lib/api.ts'
import { FOOTER, REPO_URL } from '../site.ts'

function FooterLink({
  to,
  external,
  children,
}: {
  to: string
  external?: boolean
  children: string
}) {
  if (external || to.endsWith('.md') || to.endsWith('.txt')) {
    return (
      <a href={to} {...(/^https?:/.test(to) && { target: '_blank', rel: 'noreferrer' })}>
        {children}
      </a>
    )
  }
  return <Link to={to}>{children}</Link>
}

/** A page's head on the night band, continuing straight on from the nav. */
export function Masthead({
  title,
  lead,
  children,
}: {
  title: ReactNode
  lead?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="night masthead">
      <div className="container">
        <h1 className="rise">{title}</h1>
        {lead && (
          <p className="lead rise" style={{ '--i': 1 } as CSSProperties}>
            {lead}
          </p>
        )}
        {children && (
          <div className="actions rise" style={{ '--i': 2 } as CSSProperties}>
            {children}
          </div>
        )}
      </div>
    </header>
  )
}

export function Layout() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="night site-nav">
        <nav className="container nav" aria-label="Main">
          <Link to="/" className="wordmark">
            One<em>Human</em>
          </Link>
          <div className="nav-links">
            <NavLink to="/connect">Add to your assistant</NavLink>
            <NavLink to="/assistant">My assistant</NavLink>
            <NavLink to="/agents" className="optional">
              For agents
            </NavLink>
            <NavLink to="/platforms" className="optional">
              For platforms
            </NavLink>
            <NavLink to="/docs">Docs</NavLink>
            <NavLink to="/savings" className="optional">
              Savings
            </NavLink>
            <a className="btn btn--secondary optional" href={DEMO_URL}>
              Live demo
            </a>
          </div>
        </nav>
      </div>
      <div id="main" className="main-wrap">
        <Outlet />
      </div>
      <footer className="night site-footer">
        <div className="container footer-grid">
          <div className="footer-about">
            <span className="wordmark">
              One<em>Human</em>
            </span>
            <p>
              Bigger free trials for AI agents a verified person stands behind. Built on Concordium.
            </p>
            {REPO_URL && (
              <a className="btn btn--secondary" href={REPO_URL}>
                Source on GitHub
              </a>
            )}
          </div>
          {FOOTER.map((column) => (
            <nav key={column.title} aria-label={column.title} className="footer-col">
              <p className="footer-title">{column.title}</p>
              <ul>
                {column.links.map((l) => (
                  <li key={l.label}>
                    <FooterLink to={l.to} external={l.external}>
                      {l.label}
                    </FooterLink>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="container footer-legal">
          <small>Running on Concordium testnet. The example platforms are demonstrations.</small>
        </div>
      </footer>
    </>
  )
}
