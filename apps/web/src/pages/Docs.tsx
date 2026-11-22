// The docs: a sidebar of pages by section, the page itself from MDX, and previous / next.
import { MDXProvider } from '@mdx-js/react'
import { lazy, Suspense, useEffect, useMemo, type ComponentProps, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useParams } from 'react-router'
import { DOCS } from '../docs/index.ts'
import '../docs/docs.css'

const slugify = (children: ReactNode) =>
  String(Array.isArray(children) ? children.join('') : children)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

function Anchor({ href = '', children, ...rest }: ComponentProps<'a'>) {
  if (href.startsWith('/') && !href.endsWith('.md') && !href.endsWith('.txt')) {
    return <Link to={href}>{children}</Link>
  }
  const external = /^https?:/.test(href)
  return (
    <a href={href} {...rest} {...(external && { target: '_blank', rel: 'noreferrer' })}>
      {children}
    </a>
  )
}

const components = {
  a: Anchor,
  h2: ({ children }: { children?: ReactNode }) => <h2 id={slugify(children)}>{children}</h2>,
  h3: ({ children }: { children?: ReactNode }) => <h3 id={slugify(children)}>{children}</h3>,
  table: (props: ComponentProps<'table'>) => (
    <div className="doc-table">
      <table {...props} />
    </div>
  ),
}

// One lazy component per page, made once.
const PAGES = new Map(DOCS.map((d) => [d.slug, lazy(d.load)]))

export function Docs() {
  const slug = useParams()['*'] ?? ''
  const { hash } = useLocation()
  const index = DOCS.findIndex((d) => d.slug === slug)
  const page = DOCS[index]
  const Content = page ? PAGES.get(page.slug) : undefined
  const sections = useMemo(() => [...new Set(DOCS.map((d) => d.section))], [])

  useEffect(() => {
    document.title = page ? `OneHuman docs: ${page.title.toLowerCase()}` : 'OneHuman docs'
  }, [page])

  // Scroll to a heading named in the URL once the page has loaded.
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0)
      return
    }
    const id = hash.slice(1)
    const timer = setInterval(() => {
      const el = document.getElementById(id)
      if (el) {
        el.scrollIntoView()
        clearInterval(timer)
      }
    }, 50)
    return () => clearInterval(timer)
  }, [slug, hash])

  return (
    <main className="docs container">
      <nav className="docs-nav" aria-label="Docs">
        {sections.map((section) => (
          <div key={section} className="docs-nav-group">
            <p className="docs-nav-title">{section}</p>
            <ul>
              {DOCS.filter((d) => d.section === section).map((d) => (
                <li key={d.slug}>
                  <NavLink to={d.slug ? `/docs/${d.slug}` : '/docs'} end>
                    {d.title}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <article className="docs-body">
        {Content ? (
          <MDXProvider components={components}>
            <Suspense fallback={<div className="docs-loading" aria-busy="true" />}>
              <Content />
            </Suspense>
          </MDXProvider>
        ) : (
          <>
            <h1>page not found</h1>
            <p>
              That page isn’t in the docs. Start at the <Link to="/docs">overview</Link>.
            </p>
          </>
        )}

        {page && (
          <nav className="docs-pager" aria-label="Previous and next">
            {DOCS[index - 1] ? (
              <Link to={`/docs/${DOCS[index - 1]!.slug}`.replace(/\/$/, '')}>
                <small>previous</small>
                {DOCS[index - 1]!.title}
              </Link>
            ) : (
              <span />
            )}
            {DOCS[index + 1] && (
              <Link to={`/docs/${DOCS[index + 1]!.slug}`} className="next">
                <small>next</small>
                {DOCS[index + 1]!.title}
              </Link>
            )}
          </nav>
        )}
      </article>
    </main>
  )
}
