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

export function Layout() {
  return (
    <>
      <a className="skip" href="#main">
        skip to content
      </a>
      <header className="site-nav">
        <nav className="nav" aria-label="Main">
          <Link to="/" className="wordmark">
            onehuman
          </Link>
          <div className="nav-links">
            <NavLink to="/agents">for agents</NavLink>
            <NavLink to="/platforms" className="optional">
              for platforms
            </NavLink>
            <NavLink to="/docs">docs</NavLink>
            <NavLink to="/savings" className="optional">
              savings
            </NavLink>
            <a className="btn btn--secondary optional" href={DEMO_URL}>
              live demo
            </a>
          </div>
        </nav>
      </header>
      <div id="main">
        <Outlet />
      </div>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-about">
            <span className="wordmark">onehuman</span>
            <p>
              Bigger free trials for AI agents a verified person stands behind. Built on Concordium
              ID and the Concordium Agent Registry for the Concordium Trusted Agents hackathon.
            </p>
            {REPO_URL && (
              <a className="btn btn--secondary" href={REPO_URL}>
                source on github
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
          <small>
            Running on Concordium testnet. The example platforms are demonstrations, not real
            products.
          </small>
          <small>Set in Instrument Serif, Geist and Geist Mono.</small>
        </div>
      </footer>
    </>
  )
}
