// The OneHuman verifier, with no HTTP in it.
//
// 1. A platform asks for a challenge, and the agent signs it with its registry-linked key.
// 2. The platform opens a session with the signature. If the agent's owner already approved it
//    (a pass), the session is verified at once. Otherwise it waits for the owner's approval.
// 3. The owner opens the approval, and their wallet proves their ID from the account that owns
//    the agent. OneHuman turns the document into a code for this platform and keeps a pass.
//
// Or the owner vouches at setup (openSetupSession): the same proof, with no platform involved,
// keeps the pass straight away, so every platform verifies the agent at its first sign-up.
import type {
  PresentationFailure,
  ProofChecker,
  RegistryClient,
  RequestContext,
} from '@onehuman/chain'
import {
  createChallenge,
  DEFAULT_PASS_POLICY,
  newPass,
  randomHex,
  signupMessage,
  usePass,
  verifyAgentSignature,
  type IdentityCodes,
  type PassPolicy,
} from '@onehuman/core'
import type { Session, Store } from './store.ts'

export interface Platform {
  id: string
  name: string
  /** Where the platform's sign-up lives. Agents check this before signing a challenge for it. */
  origin: string
}

export type ErrorCode =
  | 'challenge_invalid'
  | 'agent_not_found'
  | 'agent_inactive'
  | 'agent_key_missing'
  | 'agent_not_authenticated'
  | 'session_not_found'
  | 'session_closed'
  | 'session_expired'
  | 'request_not_issued'
  | 'wrong_account'
  | 'owner_changed'
  | `proof_${PresentationFailure}`

export class VerifierError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string = code,
  ) {
    super(message)
  }
}

export interface VerifierDeps {
  registry: Pick<RegistryClient, 'agent' | 'keyOwner'>
  proofs: ProofChecker
  codes: IdentityCodes
  store: Store
  /** Platform ids to display names. */
  platforms: Map<string, Platform>
  /** Where the human approves, such as http://localhost:5173/approve. The session id is appended. */
  approvalUrl: string
  /** The site the wallet request comes from. Must match the page that asks the wallet. */
  resourceId: string
  sessionTtlMs?: number
  passPolicy?: PassPolicy
  /** Called with each presentation that passes, for capturing test fixtures. Off by default. */
  onPresentationAccepted?: (record: { context: RequestContext; presentation: unknown }) => void
  now?: () => number
}

/** What a platform sees: never the person, only their code for this platform. */
export interface SessionView {
  id: string
  agentTokenId: string
  status: Session['status']
  verifiedBy: Session['verifiedBy']
  identifier: string | null
  approvalUrl: string | null
  expiresAt: number
}

/** What the person approving sees. */
export interface ApprovalView {
  id: string
  /** 'setup' when the owner vouches before any platform asks. */
  kind: 'platform' | 'setup'
  platform: Platform
  agentTokenId: string
  ownerAccount: string
  status: Session['status']
  expiresAt: number
}

const DAY = 24 * 60 * 60 * 1000
/** The platform id of a setup session: the owner vouching before any platform asks. */
export const SETUP = '_setup'

export function createVerifier(deps: VerifierDeps) {
  const now = deps.now ?? Date.now
  const ttl = deps.sessionTtlMs ?? DAY
  const policy = deps.passPolicy ?? DEFAULT_PASS_POLICY
  const { store, registry } = deps

  const platformOf = (id: string): Platform =>
    id === SETUP
      ? { id, name: 'OneHuman', origin: deps.resourceId }
      : (deps.platforms.get(id) ?? { id, name: id, origin: '' })

  async function load(id: string): Promise<Session> {
    const session = await store.getSession(id)
    if (!session) throw new VerifierError('session_not_found')
    if (session.status === 'pending' && session.expiresAt <= now()) {
      session.status = 'expired'
      await store.putSession(session)
    }
    return session
  }

  function sessionView(s: Session): SessionView {
    return {
      id: s.id,
      agentTokenId: s.agentTokenId,
      status: s.status,
      verifiedBy: s.verifiedBy,
      identifier: s.identifier,
      approvalUrl: s.status === 'pending' ? `${deps.approvalUrl}/${s.id}` : null,
      expiresAt: s.expiresAt,
    }
  }

  const anchoring = new Map<string, Promise<unknown>>()
  const requestPurpose = (session: Session) =>
    session.platformId === SETUP
      ? `Vouch for agent #${session.agentTokenId} with OneHuman`
      : `Approve agent #${session.agentTokenId} for a bigger trial on ${platformOf(session.platformId).name}`

  async function anchorFor(session: Session): Promise<unknown> {
    const nonce = randomHex(32)
    const json = await deps.proofs.anchorRequest({
      nonce,
      connectionId: session.id,
      resourceId: deps.resourceId,
      purpose: requestPurpose(session),
    })
    const latest = await load(session.id)
    latest.request = { nonce, json }
    await store.putSession(latest)
    return json
  }

  function approvalView(s: Session): ApprovalView {
    return {
      id: s.id,
      kind: s.platformId === SETUP ? 'setup' : 'platform',
      platform: platformOf(s.platformId),
      agentTokenId: s.agentTokenId,
      ownerAccount: s.ownerAccount,
      status: s.status,
      expiresAt: s.expiresAt,
    }
  }

  /** Confirms the caller holds the key the agent's owner linked to it in the registry. */
  async function authenticateAgent(input: {
    platformId: string
    agentTokenId: string
    challenge: string
    signature: string
  }) {
    // Take the challenge first, so a failed attempt still burns it.
    const challenge = await store.takeChallenge(input.challenge)
    if (!challenge || challenge.platformId !== input.platformId || challenge.expiresAt <= now()) {
      throw new VerifierError('challenge_invalid')
    }
    const agent = await registry.agent(input.agentTokenId)
    if (!agent) throw new VerifierError('agent_not_found')
    if (!agent.active) throw new VerifierError('agent_inactive')
    if (!agent.linkedKey) throw new VerifierError('agent_key_missing')

    const message = signupMessage({
      platformId: input.platformId,
      agentTokenId: agent.tokenId,
      challenge: input.challenge,
    })
    const signed = await verifyAgentSignature(
      agent.linkedKey.publicKeyHex,
      message,
      input.signature,
    )
    // The key must also be registered to the same owner, which proves the owner controls it.
    if (!signed || (await registry.keyOwner(agent.linkedKey)) !== agent.ownerAccount) {
      throw new VerifierError('agent_not_authenticated')
    }
    return agent
  }

  return {
    async createChallenge(platformId: string) {
      const challenge = createChallenge(platformId, now())
      await store.putChallenge(challenge)
      return { challenge: challenge.challenge, expiresAt: challenge.expiresAt }
    },

    async openSession(
      platformId: string,
      input: { agentTokenId: string; challenge: string; signature: string },
    ): Promise<SessionView> {
      const agent = await authenticateAgent({ platformId, ...input })
      const at = now()
      const session: Session = {
        id: crypto.randomUUID(),
        platformId,
        agentTokenId: agent.tokenId,
        ownerAccount: agent.ownerAccount,
        status: 'pending',
        verifiedBy: null,
        identifier: null,
        createdAt: at,
        expiresAt: at + ttl,
        request: null,
      }

      const pass = await store.getPass(agent.tokenId)
      if (pass) {
        const decision = usePass(
          pass,
          { ownerAccount: agent.ownerAccount, platformId, now: at },
          policy,
        )
        if (decision.ok) {
          await store.putPass(decision.pass)
          session.status = 'verified'
          session.verifiedBy = 'pass'
          session.identifier = await deps.codes.platformIdentifier(platformId, pass.personCode)
        } else if (decision.reason === 'owner_changed') {
          // The approval was for the previous owner. The new owner must approve for themselves.
          await store.deletePass(agent.tokenId)
        }
      }
      await store.putSession(session)
      return sessionView(session)
    },

    /**
     * The owner vouches at setup, before any platform asks. Returns null when the agent already
     * has a pass from its current owner, so there is nothing to approve.
     */
    async openSetupSession(agentTokenId: string): Promise<{ id: string } | null> {
      const agent = await registry.agent(agentTokenId)
      if (!agent) throw new VerifierError('agent_not_found')
      if (!agent.active) throw new VerifierError('agent_inactive')
      if (!agent.linkedKey) throw new VerifierError('agent_key_missing')
      const pass = await store.getPass(agent.tokenId)
      if (pass?.ownerAccount === agent.ownerAccount) return null
      const at = now()
      const session: Session = {
        id: crypto.randomUUID(),
        platformId: SETUP,
        agentTokenId: agent.tokenId,
        ownerAccount: agent.ownerAccount,
        status: 'pending',
        verifiedBy: null,
        identifier: null,
        createdAt: at,
        expiresAt: at + ttl,
        request: null,
      }
      await store.putSession(session)
      return { id: session.id }
    },

    async getSession(platformId: string, id: string): Promise<SessionView> {
      const session = await load(id)
      // Platforms can only see their own sessions; don't reveal that others exist.
      if (session.platformId !== platformId) throw new VerifierError('session_not_found')
      // The owner may have vouched since this session opened (at setup, or on another platform):
      // a waiting session then resolves through the pass, with no approval needed.
      if (session.status === 'pending') {
        const pass = await store.getPass(session.agentTokenId)
        if (pass?.ownerAccount === session.ownerAccount) {
          const at = now()
          const decision = usePass(
            pass,
            { ownerAccount: session.ownerAccount, platformId, now: at },
            policy,
          )
          if (decision.ok) {
            await store.putPass(decision.pass)
            session.status = 'verified'
            session.verifiedBy = 'pass'
            session.identifier = await deps.codes.platformIdentifier(platformId, pass.personCode)
            session.request = null
            await store.putSession(session)
          }
        }
      }
      return sessionView(session)
    },

    async approvalView(id: string): Promise<ApprovalView> {
      return approvalView(await load(id))
    },

    /** Anchors the wallet request for this approval, once, and returns it for the wallet. */
    async issueRequest(id: string): Promise<unknown> {
      const session = await load(id)
      if (session.status === 'expired') throw new VerifierError('session_expired')
      if (session.status !== 'pending') throw new VerifierError('session_closed')
      if (session.request) return session.request.json

      // Anchoring costs a transaction, so concurrent calls share the one in flight.
      let pending = anchoring.get(id)
      if (!pending) {
        pending = anchorFor(session).finally(() => anchoring.delete(id))
        anchoring.set(id, pending)
      }
      return pending
    },

    async submitPresentation(id: string, presentation: unknown): Promise<ApprovalView> {
      const session = await load(id)
      if (session.status === 'expired') throw new VerifierError('session_expired')
      if (session.status !== 'pending') throw new VerifierError('session_closed')
      if (!session.request) throw new VerifierError('request_not_issued')

      const context: RequestContext = {
        nonce: session.request.nonce,
        connectionId: session.id,
        resourceId: deps.resourceId,
        purpose: requestPurpose(session),
      }
      const result = await deps.proofs.checkPresentation(presentation, context)
      if (!result.ok) throw new VerifierError(`proof_${result.reason}`, result.detail)
      if (result.account !== session.ownerAccount) {
        throw new VerifierError(
          'wrong_account',
          'The proof came from an account that does not own this agent.',
        )
      }
      // The agent may have changed hands since the session opened.
      const agent = await registry.agent(session.agentTokenId)
      if (agent?.ownerAccount !== session.ownerAccount) throw new VerifierError('owner_changed')

      deps.onPresentationAccepted?.({ context, presentation })
      const personCode = await deps.codes.personCode(result.document)
      const at = now()
      if (session.platformId === SETUP) {
        // Vouching at setup: keep the pass; each platform gets its code at its own sign-up.
        await store.putPass(newPass(session.agentTokenId, session.ownerAccount, personCode, at))
        session.status = 'verified'
        session.verifiedBy = 'approval'
        session.request = null
        await store.putSession(session)
        return approvalView(session)
      }
      const decision = usePass(
        newPass(session.agentTokenId, session.ownerAccount, personCode, at),
        { ownerAccount: session.ownerAccount, platformId: session.platformId, now: at },
        policy,
      )
      if (decision.ok) await store.putPass(decision.pass)

      session.status = 'verified'
      session.verifiedBy = 'approval'
      session.identifier = await deps.codes.platformIdentifier(session.platformId, personCode)
      session.request = null
      await store.putSession(session)
      return approvalView(session)
    },

    /**
     * What an agent's owner sees about it: whether they vouched, and where it signed up. Platform
     * codes stay out of it; the owner needs to know where, not the codes.
     */
    async ownerView(agentTokenId: string, ownerAccount: string) {
      const pass = await store.getPass(agentTokenId)
      const sessions = (await store.sessionsForAgent(agentTokenId))
        .filter((s) => s.ownerAccount === ownerAccount && s.platformId !== SETUP)
        .sort((a, b) => b.createdAt - a.createdAt)
      return {
        vouched: pass?.ownerAccount === ownerAccount,
        vouchedAt: pass?.ownerAccount === ownerAccount ? pass.approvedAt : null,
        signUps: sessions.map((s) => ({
          platform: platformOf(s.platformId),
          status: s.status,
          verifiedBy: s.verifiedBy,
          at: s.createdAt,
        })),
      }
    },

    /** Whether the agent's current owner has vouched for it (it holds a pass). */
    async hasPass(agentTokenId: string, ownerAccount: string): Promise<boolean> {
      return (await store.getPass(agentTokenId))?.ownerAccount === ownerAccount
    },

    /** Withdraws an agent's approval, so its owner must approve again. */
    async revokePass(agentTokenId: string): Promise<boolean> {
      return store.deletePass(agentTokenId)
    },
  }
}

export type Verifier = ReturnType<typeof createVerifier>
