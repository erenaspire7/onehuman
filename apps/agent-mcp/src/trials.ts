// The agent's side of OneHuman trials, with no MCP in it: sign up with a proof of identity,
// work on the small trial, and ask the human to approve only when credits actually run low.
import { ChallengeRefused, type AgentSigner } from '@onehuman/sdk'

/** Below this many credits, the agent passes its human the approval link. */
export const LOW_CREDITS = 30

type Verification =
  | { status: 'none' | 'expired' | 'already_claimed' }
  | { status: 'pending'; approvalUrl: string }
  | { status: 'verified'; via: 'approval' | 'pass' }
  | { status: 'refused'; reason: string }

interface AccountView {
  trial: 'small' | 'big'
  credits: number
  verification: Verification
}

export interface SavedAccounts {
  load(): Promise<Record<string, string>>
  save(accounts: Record<string, string>): Promise<void>
}

export interface TrialsConfig {
  /** Display name to the platform's base URL. */
  platforms: Record<string, string>
  signer: AgentSigner
  agentTokenId: string
  /** Where the owner links this agent's key, if the platform can't confirm the agent. */
  setupLink: () => Promise<string | null>
  accounts: SavedAccounts
  fetch?: typeof fetch
  /**
   * Buys more credits when a trial runs out, if the person allows it (the hosted connector pays
   * over x402 from their budget). Returns what happened, for the assistant to pass on.
   */
  topUp?: (platform: string, apiKey: string) => Promise<{ ok: boolean; note: string }>
}

const TRIAL_NAME = { small: '$1 trial', big: '$5 trial' } as const

export function createTrials(config: TrialsConfig) {
  const doFetch = config.fetch ?? fetch
  let keys: Record<string, string> | null = null
  const apiKeys = async () => (keys ??= await config.accounts.load())

  function urlOf(platform: string): string {
    const url = config.platforms[platform]
    if (!url) throw new Error(`Unknown platform "${platform}". Use list_platforms to see them.`)
    return url.replace(/\/$/, '')
  }

  async function call(platform: string, path: string, body?: unknown) {
    const apiKey = (await apiKeys())[platform]
    const response = await doFetch(`${urlOf(platform)}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey && { Authorization: `Bearer ${apiKey}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return {
      status: response.status,
      json: (await response.json().catch(() => ({}))) as Record<string, unknown>,
    }
  }

  /** Gets a challenge from the platform and signs it, if the platform is who it says it is. */
  async function proof(platform: string) {
    const { status, json } = await call(platform, '/v1/signup/challenge', {})
    if (status !== 200)
      throw new Error(`${platform} could not start a sign-up (${json.error ?? status}).`)
    return config.signer.signChallenge({
      platformUrl: urlOf(platform),
      platformId: String(json.platformId),
      challenge: String(json.challenge),
    })
  }

  async function describe(platform: string, account: AccountView): Promise<string> {
    const head = `You are on ${platform}'s ${TRIAL_NAME[account.trial]} with ${account.credits} credits left.`
    const v = account.verification
    switch (v.status) {
      case 'verified':
        return v.via === 'pass'
          ? `${head} You were upgraded instantly, because your human has already approved you with OneHuman.`
          : `${head} Your human approved you, so you have the bigger trial.`
      case 'pending':
        return account.credits <= LOW_CREDITS
          ? `${head} You're running low. Ask your human to approve you once, here: ${v.approvalUrl}\n` +
              'It takes them a few seconds in their Concordium wallet, and after that other platforms using OneHuman upgrade you without asking again.'
          : `${head} If you run low, you'll get a link your human can use to unlock the bigger trial. No need to ask them yet.`
      case 'already_claimed':
        return (
          `${head} The person you are helping has already had ${platform}'s bigger trial, through ` +
          'another assistant or account: each person gets it once per platform, so this account stays ' +
          'on the small one. Nothing is wrong. Tell them in a sentence, so it doesn’t look like a ' +
          'mistake; the other platforms still give you the bigger trial.'
        )
      case 'refused': {
        if (v.reason === 'agent_not_authenticated' || v.reason === 'agent_key_missing') {
          const link = await config.setupLink()
          return (
            `${head} ${platform} couldn't confirm you are agent #${config.agentTokenId}, so the bigger trial isn't available.` +
            (link
              ? ` Ask your human to link your key to you in the Agent Registry, here: ${link}`
              : '')
          )
        }
        return `${head} The bigger trial isn't available (${v.reason}).`
      }
      case 'expired':
        return `${head} The approval link expired.`
      default:
        return head
    }
  }

  async function account(platform: string): Promise<AccountView | null> {
    if (!(await apiKeys())[platform]) return null
    let { status, json } = await call(platform, '/v1/account')
    if (status !== 200) throw new Error(`Could not check ${platform} (${json.error ?? status}).`)
    if ((json as unknown as AccountView).verification.status === 'expired') {
      ;({ status, json } = await call(platform, '/v1/account/verification', await proof(platform)))
      if (status !== 200)
        throw new Error(
          `The approval link expired and could not be renewed (${json.error ?? status}).`,
        )
    }
    return json as unknown as AccountView
  }

  const notSignedUp = (platform: string) =>
    `You have not signed up to ${platform} yet. Use sign_up_for_trial first.`

  return {
    async listPlatforms(): Promise<string> {
      const lines = await Promise.all(
        Object.keys(config.platforms).map(async (name) => {
          const a = await account(name).catch(() => null)
          return a
            ? `- ${name}: ${TRIAL_NAME[a.trial]}, ${a.credits} credits left`
            : `- ${name}: not signed up`
        }),
      )
      return `Platforms that give trials through OneHuman:\n${lines.join('\n')}`
    },

    async signUp(platform: string): Promise<string> {
      const existing = await account(platform)
      if (existing)
        return `You already have a ${platform} account. ${await describe(platform, existing)}`
      let signed
      try {
        signed = await proof(platform)
      } catch (error) {
        if (error instanceof ChallengeRefused)
          return `Did not sign up to ${platform}. ${error.message}`
        throw error
      }
      const { status, json } = await call(platform, '/v1/signup', signed)
      if (status !== 201)
        throw new Error(`${platform} refused the sign-up (${json.error ?? status}).`)
      const saved = { ...(await apiKeys()), [platform]: String(json.apiKey) }
      keys = saved
      await config.accounts.save(saved)
      return `Signed up to ${platform}. ${await describe(platform, json as unknown as AccountView)}`
    },

    async checkTrial(platform: string): Promise<string> {
      const a = await account(platform)
      return a ? describe(platform, a) : notSignedUp(platform)
    },

    async generate(platform: string, prompt: string): Promise<string> {
      if (!(await apiKeys())[platform]) return notSignedUp(platform)
      let { status, json } = await call(platform, '/v1/complete', { prompt })
      let bought = ''
      if (status === 402 && config.topUp) {
        const apiKey = (await apiKeys())[platform] as string
        const result = await config.topUp(platform, apiKey)
        bought = `\n\n${result.note}`
        if (result.ok) ({ status, json } = await call(platform, '/v1/complete', { prompt }))
      }
      if (status === 402) {
        const a = await account(platform)
        return `You are out of credits on ${platform}. ${a ? await describe(platform, a) : ''}${bought}`
      }
      if (status !== 200)
        throw new Error(`The call to ${platform} failed (${json.error ?? status}).`)
      const view = json as unknown as AccountView & { output: string }
      const footer = `(${platform}: ${TRIAL_NAME[view.trial]}, ${view.credits} credits left)`
      // Only interrupt the work to involve the human when credits actually run low.
      const lowAndWaiting = view.verification.status === 'pending' && view.credits <= LOW_CREDITS
      return (
        `${view.output}\n\n${footer}${bought}` +
        (lowAndWaiting ? `\n\n${await describe(platform, view)}` : '')
      )
    },
  }
}

export type Trials = ReturnType<typeof createTrials>
