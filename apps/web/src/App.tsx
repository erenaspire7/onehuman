import { lazy, Suspense } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { Layout } from './components/Layout.tsx'
import { Agents } from './pages/Agents.tsx'
import { Connect } from './pages/Connect.tsx'
import { Docs } from './pages/Docs.tsx'
import { Home } from './pages/Home.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { Platforms } from './pages/Platforms.tsx'
import { Savings } from './pages/Savings.tsx'

// The wallet pages pull in the Concordium SDK, so they load only when visited.
const Approve = lazy(() => import('./pages/Approve.tsx').then((m) => ({ default: m.Approve })))
const Setup = lazy(() => import('./pages/Setup.tsx').then((m) => ({ default: m.Setup })))
const MyAssistant = lazy(() =>
  import('./pages/MyAssistant.tsx').then((m) => ({ default: m.MyAssistant })),
)
const wallet = (page: React.ReactNode) => (
  <Suspense fallback={<main className="screen" aria-busy="true" />}>{page}</Suspense>
)

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/approve/:id', element: wallet(<Approve />) },
      { path: '/setup', element: wallet(<Setup />) },
      { path: '/assistant', element: wallet(<MyAssistant />) },
      { path: '/agents', element: <Agents /> },
      { path: '/connect', element: <Connect /> },
      { path: '/docs/*', element: <Docs /> },
      { path: '/savings', element: <Savings /> },
      { path: '/platforms', element: <Platforms /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function App() {
  return <RouterProvider router={router} />
}
