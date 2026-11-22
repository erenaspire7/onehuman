// What a platform's server uses to talk to OneHuman. Keep the API key on the server.

export type SessionStatus = 'pending' | 'verified' | 'expired'

export interface Session {
  id: string
  agentTokenId: string
  status: SessionStatus
  verifiedBy: 'approval' | 'pass' | null
  /**
   * The person's code for your platform, once verified. Allow one bigger trial per code:
   * the same person always gets the same code here, whichever agent or account they use.
   */
  identifier: string | null
  /** Send this to the agent, so it can ask its human to approve. Null once settled. */
  approvalUrl: string | null
  expiresAt: number
}

export interface Challenge {
  /** Your platform's id at OneHuman. Agents check it against your site before signing. */
  platformId: string
  challenge: string
  expiresAt: number
}

export class OneHumanError extends Error {
  constructor(
    /** Such as agent_not_authenticated, challenge_invalid or session_not_found. */
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface OneHumanClient {
  /** A one-time challenge for an agent to sign. Hand it to the agent as is. */
  createChallenge(): Promise<Challenge>
  /** Opens a session from the agent's signed challenge. Verified at once if the agent has a pass. */
  openSession(input: {
    agentTokenId: string
    challenge: string
    signature: string
  }): Promise<Session>
  getSession(id: string): Promise<Session>
}

export function createOneHumanClient({
  baseUrl,
  apiKey,
  platformId,
  fetch: doFetch = fetch,
}: {
  baseUrl: string
  apiKey: string
  /** Your id at OneHuman, which agents check against your site. */
  platformId: string
  fetch?: typeof fetch
}): OneHumanClient {
  const root = baseUrl.replace(/\/$/, '')

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await doFetch(`${root}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    const json = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) {
      throw new OneHumanError(
        String(json.error ?? 'http_error'),
        response.status,
        String(json.message ?? `OneHuman returned ${response.status}`),
      )
    }
    return json as T
  }

  return {
    async createChallenge() {
      const { challenge, expiresAt } = await call<{ challenge: string; expiresAt: number }>(
        'POST',
        '/v1/challenges',
      )
      return { platformId, challenge, expiresAt }
    },
    openSession: (input) => call('POST', '/v1/sessions', input),
    getSession: (id) => call('GET', `/v1/sessions/${encodeURIComponent(id)}`),
  }
}
