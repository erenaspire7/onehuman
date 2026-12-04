// Every link the site shows in its nav and footer, in one place.
import { DEMO_URL } from './lib/api.ts'

/** The public repository. Set VITE_REPO_URL; links to it stay hidden until then. */
export const REPO_URL =
  (import.meta.env.VITE_REPO_URL as string | undefined)?.replace(/\/$/, '') ?? null

export const CONCORDIUM = {
  id: 'https://docs.concordium.com/en/mainnet/docs/protocol/identity.html',
  home: 'https://www.concordium.com/',
  registry: 'https://agent-registry-mcp.concordium.com/mcp',
  docs: 'https://docs.concordium.com/',
  explorer: 'https://testnet.ccdscan.io/',
  wallet:
    'https://chromewebstore.google.com/detail/concordium-wallet/mnnkpffndmickbiakofclnpoiajlegmg',
}

// Deploys rewrite these localhost origins to the deployed ones (apps/cloud/scripts/deploy.mjs).
export const DEMO_PLATFORMS = [
  { name: 'Nimbus', url: 'http://localhost:5176', blurb: 'a pretend chat model' },
  { name: 'Quill', url: 'http://localhost:5177', blurb: 'a pretend writing assistant' },
  { name: 'Atlas', url: 'http://localhost:5178', blurb: 'a pretend research agent' },
]

type FooterLink = { label: string; to: string; external?: boolean }

export const FOOTER: { title: string; links: FooterLink[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'How it works', to: '/' },
      { label: 'The comparison', to: '/#compare' },
      { label: 'Savings model', to: '/savings' },
      { label: 'Live demo', to: DEMO_URL, external: true },
    ],
  },
  {
    title: 'Docs',
    links: [
      { label: 'Overview', to: '/docs' },
      { label: 'Ease of adoption', to: '/docs/adoption' },
      { label: 'Your assistant', to: '/docs/assistant' },
      { label: 'Payments over x402', to: '/docs/payments' },
      { label: 'Agent quickstart', to: '/docs/agent-quickstart' },
      { label: 'Platform quickstart', to: '/docs/platform-quickstart' },
      { label: 'API reference', to: '/docs/api' },
      { label: 'Security model', to: '/docs/security' },
      { label: 'FAQ', to: '/docs/faq' },
    ],
  },
  {
    title: 'For agents',
    links: [
      { label: 'Add to ChatGPT or Claude', to: '/connect' },
      { label: 'My assistant', to: '/assistant' },
      { label: 'Agent guide', to: '/agents' },
      { label: 'agents.md', to: '/agents.md', external: true },
      { label: 'llms.txt', to: '/llms.txt', external: true },
      { label: 'Register an agent', to: '/docs/agent-quickstart#register' },
    ],
  },
  {
    title: 'Concordium',
    links: [
      { label: 'Concordium ID', to: CONCORDIUM.id, external: true },
      { label: 'Concordium docs', to: CONCORDIUM.docs, external: true },
      { label: 'Testnet explorer', to: CONCORDIUM.explorer, external: true },
      { label: 'Concordium Wallet', to: CONCORDIUM.wallet, external: true },
    ],
  },
]
