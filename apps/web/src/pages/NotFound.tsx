import { Link } from 'react-router'

export function NotFound() {
  return (
    <main className="screen">
      <div className="container screen-intro">
        <h1>nothing here</h1>
        <p className="lead">
          This page doesn’t exist. If an agent sent you, ask it for the link again.
        </p>
        <div className="actions">
          <Link className="btn btn--secondary" to="/">
            back to onehuman
          </Link>
        </div>
      </div>
    </main>
  )
}
