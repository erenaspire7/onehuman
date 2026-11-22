// In-memory stand-ins for Concordium, so the verifier's rules can be tested without a chain.
import type { ProofChecker, RegistryAgent, RequestContext } from '@onehuman/chain'
import {
  createIdentityCodes,
  generateAgentKey,
  signupMessage,
  type AgentKey,
  type RevealedDocument,
} from '@onehuman/core'
import { createVerifier, type Platform, type VerifierDeps } from '../src/service.ts'
import { createMemoryStore } from '../src/store.ts'

export const OWNER = 'owner-account'
export const NAMESPACE = 'test:ed25519'

export interface FakePresentation {
  account: string
  document: RevealedDocument
  nonce: string
  connectionId: string
}

export async function setup(extra: Partial<VerifierDeps> = {}) {
  let time = 1_000_000
  const agents = new Map<string, RegistryAgent>()
  const keyOwners = new Map<string, string>()
  const keys = new Map<string, AgentKey>()
  const anchored: RequestContext[] = []

  const registry = {
    async agent(tokenId: string) {
      const a = agents.get(tokenId)
      return a ? structuredClone(a) : null
    },
    async keyOwner(key: { publicKeyHex: string }) {
      return keyOwners.get(key.publicKeyHex) ?? null
    },
  }

  const proofs: ProofChecker = {
    async anchorRequest(context) {
      anchored.push(context)
      const fake = { fakeRequest: true, nonce: context.nonce, connectionId: context.connectionId }
      return fake as unknown as Awaited<ReturnType<ProofChecker['anchorRequest']>>
    },
    async checkPresentation(raw, expected) {
      const p = raw as FakePresentation
      if (p.nonce !== expected.nonce || p.connectionId !== expected.connectionId) {
        return { ok: false, reason: 'context_mismatch' }
      }
      return { ok: true, account: p.account, document: p.document, identityProvider: 0 }
    },
  }

  const store = createMemoryStore()
  const platforms = new Map<string, Platform>([
    ['nimbus', { id: 'nimbus', name: 'Nimbus', origin: 'http://nimbus.test' }],
    ['quill', { id: 'quill', name: 'Quill', origin: 'http://quill.test' }],
  ])
  const verifier = createVerifier({
    registry,
    proofs,
    codes: await createIdentityCodes(new Uint8Array(32).fill(7)),
    store,
    platforms,
    approvalUrl: 'http://web.test/approve',
    resourceId: 'http://web.test',
    passPolicy: { maxPlatforms: 2, windowMs: 30 * 24 * 60 * 60 * 1000 },
    now: () => time,
    ...extra,
  })

  /** Registers an agent whose owner linked and registered its key, like the setup page does. */
  async function registerAgent(
    tokenId: string,
    owner = OWNER,
    opts: { link?: boolean; register?: boolean } = {},
  ) {
    const key = await generateAgentKey()
    keys.set(tokenId, key)
    const linkedKey = {
      namespace: NAMESPACE,
      keyType: 'ed25519' as const,
      publicKeyHex: key.publicKeyHex,
    }
    agents.set(tokenId, {
      tokenId,
      ownerAccount: owner,
      active: true,
      linkedKey: opts.link === false ? null : linkedKey,
    })
    if (opts.register !== false) keyOwners.set(key.publicKeyHex, owner)
    return key
  }

  /** What an agent does to sign up: get a challenge through the platform and sign it. */
  async function signUp(
    platformId: string,
    tokenId: string,
    key: AgentKey | undefined = keys.get(tokenId),
  ) {
    const { challenge } = await verifier.createChallenge(platformId)
    const signature = await key!.sign(
      signupMessage({ platformId, agentTokenId: tokenId, challenge }),
    )
    return verifier.openSession(platformId, { agentTokenId: tokenId, challenge, signature })
  }

  /** What the wallet does: answer the issued request from an account, revealing a document. */
  async function approve(
    sessionId: string,
    account = OWNER,
    document = { issuer: 'DK', documentNumber: '12345' },
  ) {
    await verifier.issueRequest(sessionId)
    const session = await store.getSession(sessionId)
    const presentation: FakePresentation = {
      account,
      document,
      nonce: session!.request!.nonce,
      connectionId: sessionId,
    }
    return verifier.submitPresentation(sessionId, presentation)
  }

  return {
    verifier,
    store,
    agents,
    anchored,
    registerAgent,
    signUp,
    approve,
    advance: (ms: number) => (time += ms),
  }
}
