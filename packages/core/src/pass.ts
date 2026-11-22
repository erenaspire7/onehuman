// A pass remembers that an agent's owner approved it, so other platforms can upgrade the agent
// without asking the human again. It holds the person code, never the document.
//
// Limits keep a single approval from being farmed: a pass covers a bounded number of new
// platforms per window, and it is void as soon as the agent changes hands.

export interface PassUse {
  platformId: string
  at: number
}

export interface Pass {
  agentTokenId: string
  /** The Concordium account that owned the agent when its human approved. */
  ownerAccount: string
  personCode: string
  approvedAt: number
  uses: PassUse[]
}

export interface PassPolicy {
  maxPlatforms: number
  windowMs: number
}

export const DEFAULT_PASS_POLICY: PassPolicy = {
  maxPlatforms: 10,
  windowMs: 30 * 24 * 60 * 60 * 1000,
}

export type PassDecision =
  { ok: true; pass: Pass } | { ok: false; reason: 'owner_changed' | 'platform_limit' }

export function newPass(
  agentTokenId: string,
  ownerAccount: string,
  personCode: string,
  now: number,
): Pass {
  return { agentTokenId, ownerAccount, personCode, approvedAt: now, uses: [] }
}

/**
 * Decides whether a pass can verify a new session, and returns the pass with this use
 * recorded. Platforms already used inside the window don't count against the limit again.
 */
export function usePass(
  pass: Pass,
  request: { ownerAccount: string; platformId: string; now: number },
  policy: PassPolicy = DEFAULT_PASS_POLICY,
): PassDecision {
  if (pass.ownerAccount !== request.ownerAccount) return { ok: false, reason: 'owner_changed' }
  const since = request.now - policy.windowMs
  const recent = pass.uses.filter((use) => use.at > since)
  const platforms = new Set(recent.map((use) => use.platformId))
  if (!platforms.has(request.platformId) && platforms.size >= policy.maxPlatforms) {
    return { ok: false, reason: 'platform_limit' }
  }
  return {
    ok: true,
    pass: { ...pass, uses: [...recent, { platformId: request.platformId, at: request.now }] },
  }
}
