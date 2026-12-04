// The verifier's routes the website uses (the approval flow and public config).
export const ONEHUMAN_URL = (import.meta.env.VITE_ONEHUMAN_URL ?? 'http://localhost:8787').replace(
  /\/$/,
  '',
)
export const DEMO_URL = (import.meta.env.VITE_DEMO_URL ?? 'http://localhost:5179').replace(
  /\/$/,
  '',
)

export interface Approval {
  id: string
  kind: 'platform' | 'setup'
  platform: { id: string; name: string; origin: string }
  agentTokenId: string
  ownerAccount: string
  status: 'pending' | 'verified' | 'expired'
  expiresAt: number
}

export interface ConnectStatus {
  ownerAccount: string | null
  registered: boolean
  agentId: string | null
  vouched: boolean
  /** Whether OneHuman pays the registry fees. */
  sponsored: boolean
}

export interface PublicConfig {
  network: 'testnet' | 'mainnet'
  identityProviders: number[]
  platforms: { id: string; name: string; origin: string }[]
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${ONEHUMAN_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(
      'unreachable',
      0,
      'OneHuman could not be reached. Check your connection and try again.',
    )
  }
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    throw new ApiError(
      String(json.error ?? 'http_error'),
      response.status,
      String(json.message ?? response.statusText),
    )
  }
  return json as T
}

export const api = {
  config: () => call<PublicConfig>('GET', '/v1/config'),
  approval: (id: string) => call<Approval>('GET', `/v1/approvals/${encodeURIComponent(id)}`),
  request: (id: string) =>
    call<{ request: unknown }>('POST', `/v1/approvals/${encodeURIComponent(id)}/request`),
  /** Hosted connectors: where setup stands. */
  connectStatus: (token: string) =>
    call<ConnectStatus>('GET', `/v1/connect/${encodeURIComponent(token)}`),
  /** Hosted connectors: the owner's account, plus the classic setup link as a fallback. */
  connectOwner: (token: string, ownerAccount: string) =>
    call<ConnectStatus & { link: string }>(
      'POST',
      `/v1/connect/${encodeURIComponent(token)}/owner`,
      { ownerAccount },
    ),
  /** Hosted connectors: the next registry transaction, with OneHuman paying the fee. */
  connectSponsor: (token: string) =>
    call<{ step: 'key' | 'agent'; transaction: string; schema: string }>(
      'POST',
      `/v1/connect/${encodeURIComponent(token)}/sponsor`,
    ),
  /** Hosted connectors: open the one Concordium ID approval. */
  connectVouch: (token: string) =>
    call<{ approvalId?: string; vouched?: boolean }>(
      'POST',
      `/v1/connect/${encodeURIComponent(token)}/vouch`,
    ),
  /** A new private connector link for ChatGPT or the Claude app. */
  createConnector: () => call<{ url: string }>('POST', '/v1/connect'),
  submit: (id: string, presentation: unknown) =>
    call<Approval>('POST', `/v1/approvals/${encodeURIComponent(id)}/presentation`, {
      presentation,
    }),
}

export interface Assistant {
  agentTokenId: string
  hosted: boolean
  paused: boolean
  setupUrl: string | null
  vouched: boolean
  vouchedAt: number | null
  trials: { platform: string; trial: 'small' | 'big' | null; credits: number | null }[]
  budget: {
    capMicro: number
    balanceMicro: number
    spentThisMonthMicro: number
    deposits: { at: number; micro: number; transaction: string }[]
    payments: {
      at: number
      platform: string
      micro: number
      credits: number
      transaction: string
    }[]
  } | null
  signUps: {
    platform: { id: string; name: string; origin: string }
    status: 'pending' | 'verified' | 'expired'
    verifiedBy: 'approval' | 'pass' | null
    at: number
  }[]
}

/** The My assistant page: sign in with the wallet, then see and pause assistants. */
export const owner = {
  challenge: (account: string) =>
    call<{ message: string }>('POST', '/v1/owner/challenge', { account }),
  session: (message: string, signature: unknown) =>
    call<{ token: string; account: string }>('POST', '/v1/owner/session', { message, signature }),
  assistants: (token: string) =>
    call<{ account: string; assistants: Assistant[]; budgetAccount: string | null }>(
      'GET',
      '/v1/owner/assistants',
      undefined,
      token,
    ),
  pause: (token: string, id: string) =>
    call<{ paused: boolean }>('POST', `/v1/owner/assistants/${id}/pause`, {}, token),
  setCap: (token: string, id: string, capCcd: number) =>
    call<{ capMicro: number }>('POST', `/v1/owner/assistants/${id}/budget`, { capCcd }, token),
  deposit: (token: string, id: string, transaction: string) =>
    call<{ balanceMicro: number }>(
      'POST',
      `/v1/owner/assistants/${id}/deposit`,
      { transaction },
      token,
    ),
  resume: (token: string, id: string) =>
    call<{ paused: boolean }>('POST', `/v1/owner/assistants/${id}/resume`, {}, token),
}

export const shortAccount = (account: string) => `${account.slice(0, 6)}…${account.slice(-4)}`
