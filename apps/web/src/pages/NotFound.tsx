import { Link } from 'react-router'
import { Masthead } from '../components/Layout.tsx'

export function NotFound() {
  return (
    <main>
      <Masthead
        title={
          <>
            Nothing <em>here.</em>
          </>
        }
        lead="This page doesn’t exist. If an agent sent you, ask it for the link again."
      >
        <Link className="btn btn--primary" to="/">
          Back to OneHuman
        </Link>
      </Masthead>
    </main>
  )
}
