// The docs, in reading order. Each page is an MDX file loaded when visited.
import type { ComponentType } from 'react'

export interface DocPage {
  slug: string
  title: string
  section: string
  load: () => Promise<{ default: ComponentType }>
}

export const DOCS: DocPage[] = [
  { slug: '', title: 'Overview', section: 'Start', load: () => import('./overview.mdx') },
  { slug: 'concepts', title: 'Concepts', section: 'Start', load: () => import('./concepts.mdx') },
  {
    slug: 'adoption',
    title: 'Ease of adoption',
    section: 'Start',
    load: () => import('./adoption.mdx'),
  },
  {
    slug: 'agent-quickstart',
    title: 'Agent quickstart',
    section: 'Guides',
    load: () => import('./agent-quickstart.mdx'),
  },
  {
    slug: 'assistant',
    title: 'Your assistant',
    section: 'Guides',
    load: () => import('./assistant.mdx'),
  },
  {
    slug: 'payments',
    title: 'Payments over x402',
    section: 'Guides',
    load: () => import('./payments.mdx'),
  },
  {
    slug: 'platform-quickstart',
    title: 'Platform quickstart',
    section: 'Guides',
    load: () => import('./platform-quickstart.mdx'),
  },
  {
    slug: 'api',
    title: 'API and SDK reference',
    section: 'Reference',
    load: () => import('./api.mdx'),
  },
  {
    slug: 'security',
    title: 'Security model',
    section: 'Trust',
    load: () => import('./security.mdx'),
  },
  { slug: 'faq', title: 'FAQ', section: 'Trust', load: () => import('./faq.mdx') },
]
