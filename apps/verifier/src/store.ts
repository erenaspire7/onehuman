// Where the verifier keeps its state. The service only sees this interface, so local dev can use
// memory or a JSON file, and Cloudflare can use Durable Objects or D1 later.
import type { Pass, SignupChallenge } from '@onehuman/core'

export type SessionStatus = 'pending' | 'verified' | 'expired'

export interface Session {
  id: string
  platformId: string
  agentTokenId: string
  /** The agent's owner when the session opened. The approving proof must come from this account. */
  ownerAccount: string
  status: SessionStatus
  verifiedBy: 'approval' | 'pass' | null
  /** The person's code for this platform, once verified. */
  identifier: string | null
  createdAt: number
  expiresAt: number
  /** The wallet request, once the human has opened the approval and it was anchored. */
  request: { nonce: string; json: unknown } | null
}

export interface Store {
  /** Saves a challenge until it is taken or expires. */
  putChallenge(challenge: SignupChallenge): Promise<void>
  /** Removes and returns a challenge, so each one can be used once. */
  takeChallenge(challenge: string): Promise<SignupChallenge | null>
  getSession(id: string): Promise<Session | null>
  putSession(session: Session): Promise<void>
  /** Every session one agent opened, for its owner's view. */
  sessionsForAgent(agentTokenId: string): Promise<Session[]>
  getPass(agentTokenId: string): Promise<Pass | null>
  putPass(pass: Pass): Promise<void>
  deletePass(agentTokenId: string): Promise<boolean>
}

export function createMemoryStore(): Store & {
  snapshot(): StoreSnapshot
  load(s: StoreSnapshot): void
} {
  const challenges = new Map<string, SignupChallenge>()
  const sessions = new Map<string, Session>()
  const passes = new Map<string, Pass>()
  return {
    async putChallenge(c) {
      challenges.set(c.challenge, structuredClone(c))
    },
    async takeChallenge(challenge) {
      const found = challenges.get(challenge) ?? null
      challenges.delete(challenge)
      return found
    },
    async getSession(id) {
      const s = sessions.get(id)
      return s ? structuredClone(s) : null
    },
    async putSession(s) {
      sessions.set(s.id, structuredClone(s))
    },
    async sessionsForAgent(agentTokenId) {
      return [...sessions.values()]
        .filter((s) => s.agentTokenId === agentTokenId)
        .map((s) => structuredClone(s))
    },
    async getPass(id) {
      const p = passes.get(id)
      return p ? structuredClone(p) : null
    },
    async putPass(p) {
      passes.set(p.agentTokenId, structuredClone(p))
    },
    async deletePass(id) {
      return passes.delete(id)
    },
    snapshot() {
      return { sessions: [...sessions.values()], passes: [...passes.values()] }
    },
    load(s) {
      for (const session of s.sessions) sessions.set(session.id, session)
      for (const pass of s.passes) passes.set(pass.agentTokenId, pass)
    },
  }
}

export interface StoreSnapshot {
  sessions: Session[]
  passes: Pass[]
}
