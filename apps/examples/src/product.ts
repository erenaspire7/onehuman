// A pretend AI product that uses OneHuman the way a real one would.
//
// Everyone who signs up gets the small trial straight away. An agent can also prove who it is;
// once its owner has approved it with OneHuman, the account moves to the big trial, but only
// once per person on this product (OneHuman's code for the person is the same every time).
import { OneHumanError, type OneHumanClient, type Session } from '@onehuman/sdk'

export const TRIALS = {
  /** $1 of credits for everyone. */
  small: 100,
  /** $5 of credits for agents a verified person stands behind. */
  big: 500,
  costPerCall: 10,
} as const

export type VerificationState =
  | { status: 'none' }
  | { status: 'pending'; sessionId: string; approvalUrl: string }
  | { status: 'verified'; via: 'approval' | 'pass' }
  | { status: 'expired' }
  | { status: 'already_claimed' }
  | { status: 'refused'; reason: string }

/** A paid top-up, recorded with its on-chain transaction. */
export interface Purchase {
  at: number
  credits: number
  /** The settled x402 payment's transaction hash on Concordium. */
  transaction: string
}

interface Account {
  apiKey: string
  agentTokenId: string | null
  trial: 'small' | 'big'
  granted: number
  spent: number
  verification: VerificationState
  purchases?: Purchase[]
}

export interface AccountView {
  trial: 'small' | 'big'
  credits: number
  agentTokenId: string | null
  verification: VerificationState
}

export type ProductEvent = {
  at: number
  kind:
    | 'signup'
    | 'approval_requested'
    | 'upgraded'
    | 'impersonator_refused'
    | 'repeat_refused'
    | 'refused'
    | 'topped_up'
  agentTokenId: string | null
  detail?: string
}

export interface AgentProof {
  agentTokenId: string
  challenge: string
  signature: string
}

export class ProductError extends Error {
  constructor(
    readonly code:
      'unauthorized' | 'out_of_credits' | 'not_an_agent' | 'nothing_to_renew' | 'unavailable',
    message: string = code,
  ) {
    super(message)
  }
}

export function createProduct({
  id,
  name,
  onehuman,
  now = Date.now,
  answer,
}: {
  id: string
  name: string
  onehuman: OneHumanClient
  now?: () => number
  /** The product's real work, such as a model call. Without it, answers are placeholders. */
  answer?: (prompt: string, agent: boolean) => Promise<string>
}) {
  const accounts = new Map<string, Account>()
  /** OneHuman's code for each person who already has a big trial here, and their account. */
  const claimed = new Map<string, string>()
  const events: ProductEvent[] = []
  const refreshing = new Set<string>()

  function log(kind: ProductEvent['kind'], account: Account, detail?: string): ProductEvent {
    const event: ProductEvent = { at: now(), kind, agentTokenId: account.agentTokenId, detail }
    events.push(event)
    if (events.length > 500) events.shift()
    return event
  }

  function find(apiKey: string): Account {
    const account = accounts.get(apiKey)
    if (!account) throw new ProductError('unauthorized')
    return account
  }

  function view(account: Account): AccountView {
    return {
      trial: account.trial,
      credits: account.granted - account.spent,
      agentTokenId: account.agentTokenId,
      verification: account.verification,
    }
  }

  function apply(account: Account, session: Session) {
    if (session.status === 'pending' && session.approvalUrl) {
      const wasPending = account.verification.status === 'pending'
      account.verification = {
        status: 'pending',
        sessionId: session.id,
        approvalUrl: session.approvalUrl,
      }
      if (!wasPending) log('approval_requested', account)
    } else if (session.status === 'expired') {
      account.verification = { status: 'expired' }
    } else if (session.status === 'verified' && session.identifier) {
      const holder = claimed.get(session.identifier)
      if (holder && holder !== account.apiKey) {
        account.verification = { status: 'already_claimed' }
        log('repeat_refused', account)
        return
      }
      claimed.set(session.identifier, account.apiKey)
      account.trial = 'big'
      account.granted = TRIALS.big
      account.verification = { status: 'verified', via: session.verifiedBy ?? 'approval' }
      log('upgraded', account, session.verifiedBy ?? undefined)
    }
  }

  async function verify(account: Account, proof: AgentProof) {
    try {
      apply(account, await onehuman.openSession(proof))
    } catch (error) {
      if (!(error instanceof OneHumanError)) throw error
      account.verification = { status: 'refused', reason: error.code }
      log(
        error.code === 'agent_not_authenticated' ? 'impersonator_refused' : 'refused',
        account,
        error.code,
      )
    }
  }

  /** Brings a pending verification up to date with OneHuman. */
  async function refresh(account: Account) {
    if (account.verification.status !== 'pending' || refreshing.has(account.apiKey)) return
    refreshing.add(account.apiKey)
    try {
      apply(account, await onehuman.getSession(account.verification.sessionId))
    } catch {
      // Try again on the next request; the trial keeps working meanwhile.
    } finally {
      refreshing.delete(account.apiKey)
    }
  }

  return {
    id,
    name,

    /** A challenge for an agent to sign, so it can prove who it is at sign-up. */
    challenge: () => onehuman.createChallenge(),

    async signUp(proof?: AgentProof): Promise<AccountView & { apiKey: string }> {
      const account: Account = {
        apiKey: `${id}_${crypto.randomUUID().replaceAll('-', '')}`,
        agentTokenId: proof?.agentTokenId ?? null,
        trial: 'small',
        granted: TRIALS.small,
        spent: 0,
        verification: { status: 'none' },
      }
      accounts.set(account.apiKey, account)
      const signup = log('signup', account)
      if (proof) await verify(account, proof)
      // A refused agent claim shows as the refusal alone, so impostors don't read as agents.
      if (account.verification.status === 'refused') {
        const i = events.indexOf(signup)
        if (i !== -1) events.splice(i, 1)
      }
      return { apiKey: account.apiKey, ...view(account) }
    },

    async account(apiKey: string): Promise<AccountView> {
      const account = find(apiKey)
      await refresh(account)
      return view(account)
    },

    /** Starts a fresh approval when the last one expired. */
    async renewVerification(apiKey: string, proof: AgentProof): Promise<AccountView> {
      const account = find(apiKey)
      if (!account.agentTokenId || account.agentTokenId !== proof.agentTokenId)
        throw new ProductError('not_an_agent')
      await refresh(account)
      if (account.verification.status !== 'expired') throw new ProductError('nothing_to_renew')
      await verify(account, proof)
      return view(account)
    },

    async complete(apiKey: string, prompt: string) {
      const account = find(apiKey)
      await refresh(account)
      if (account.granted - account.spent < TRIALS.costPerCall)
        throw new ProductError('out_of_credits')
      // Charged up front so parallel calls can't overspend; refunded if the work fails.
      account.spent += TRIALS.costPerCall
      let output: string
      try {
        output = answer
          ? await answer(
              prompt,
              // A proven agent: it claimed an agent at sign-up and wasn't refused.
              account.agentTokenId !== null && account.verification.status !== 'refused',
            )
          : `${name} says: here is a pretend answer to "${prompt.slice(0, 120)}".`
      } catch {
        account.spent -= TRIALS.costPerCall
        throw new ProductError('unavailable')
      }
      return { output, ...view(account) }
    },

    /** For filming: spends an account's trial down to `left` credits, so a top-up can be shown. */
    useUp(apiKey: string, left = 0): AccountView {
      const account = find(apiKey)
      account.spent = Math.max(account.spent, account.granted - left)
      return view(account)
    },

    /** Credits bought with a settled payment. Each transaction counts once. */
    addCredits(apiKey: string, credits: number, transaction: string): AccountView {
      const account = find(apiKey)
      account.purchases ??= []
      if (!account.purchases.some((p) => p.transaction === transaction)) {
        account.purchases.push({ at: now(), credits, transaction })
        account.granted += credits
        log('topped_up', account, transaction)
      }
      return view(account)
    },

    /** Checks every pending approval with OneHuman, so upgrades show without waiting for the agent. */
    async refreshPending() {
      const pending = [...accounts.values()].filter((a) => a.verification.status === 'pending')
      await Promise.all(pending.map(refresh))
    },

    stats() {
      const all = [...accounts.values()]
      const count = (test: (a: Account) => boolean) => all.filter(test).length
      return {
        id,
        name,
        signups: all.length,
        smallTrials: count((a) => a.trial === 'small'),
        bigTrials: count((a) => a.trial === 'big'),
        awaitingApproval: count((a) => a.verification.status === 'pending'),
        impersonatorsRefused: count(
          (a) =>
            a.verification.status === 'refused' &&
            a.verification.reason === 'agent_not_authenticated',
        ),
        repeatClaimsRefused: count((a) => a.verification.status === 'already_claimed'),
        creditsSpent: all.reduce((sum, a) => sum + a.spent, 0),
      }
    },

    events(since = 0) {
      return events.filter((e) => e.at > since)
    },

    /** Everything the product knows, for runtimes that keep state outside memory. */
    snapshot(): ProductSnapshot {
      return structuredClone({
        accounts: [...accounts.values()],
        claimed: [...claimed.entries()],
        events,
      })
    },

    load(saved: ProductSnapshot) {
      accounts.clear()
      claimed.clear()
      events.length = 0
      for (const account of structuredClone(saved.accounts)) accounts.set(account.apiKey, account)
      for (const [identifier, apiKey] of saved.claimed) claimed.set(identifier, apiKey)
      events.push(...structuredClone(saved.events))
    },
  }
}

export interface ProductSnapshot {
  accounts: Account[]
  claimed: [string, string][]
  events: ProductEvent[]
}

export type Product = ReturnType<typeof createProduct>
