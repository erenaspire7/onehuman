import { Link, NavLink, Outlet } from 'react-router'
import { DEMO_URL } from '../lib/api.ts'

export function Layout() {
  return (
    <>
      <header className="site-nav">
        <nav className="nav" aria-label="Main">
          <Link to="/" className="wordmark">
            onehuman
          </Link>
          <div className="nav-links">
            <NavLink to="/savings" className="optional">
              savings
            </NavLink>
            <NavLink to="/platforms">for platforms</NavLink>
            <a className="btn btn--secondary optional" href={DEMO_URL}>
              live demo
            </a>
          </div>
        </nav>
      </header>
      <Outlet />
      <footer className="site-footer">
        <div className="container colophon">
          <div>
            <span className="wordmark">onehuman</span>
            <p>
              Built for the Concordium Trusted Agents hackathon on Concordium ID and the Concordium
              Agent Registry, and running on Concordium testnet. Set in Instrument Serif, Geist and
              Geist Mono.
            </p>
          </div>
          <nav aria-label="Footer">
            <Link to="/">how it works</Link>
            <Link to="/savings">savings</Link>
            <Link to="/platforms">for platforms</Link>
            <a href={DEMO_URL}>live demo</a>
          </nav>
        </div>
      </footer>
    </>
  )
}
