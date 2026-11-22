// What an agent uses to sign up with its registry-linked key.
//
// The danger: a platform hands the agent a challenge to sign, and a dishonest platform could
// pass along a challenge it got by posing as the agent somewhere else, then use the signature
// there. So before signing, the agent checks with OneHuman that the platform named in the
// challenge really lives at the site the agent is signing up to.
import { signupMessage, type AgentKey } from '@onehuman/core'

export interface PublicPlatform {
  id: string
  name: string
  origin: string
}

export class ChallengeRefused extends Error {}

export interface AgentSigner {
  publicKeyHex: string
  /**
   * Signs a sign-up challenge from the platform at `platformUrl`, after checking that the
   * challenge's platform id belongs to that site.
   */
  signChallenge(input: {
    platformUrl: string
    platformId: string
    challenge: string
  }): Promise<{ agentTokenId: string; challenge: string; signature: string }>
}

export function createAgentSigner({
  key,
  agentTokenId,
  verifierUrl,
  fetch: doFetch = fetch,
}: {
  key: AgentKey
  agentTokenId: string
  verifierUrl: string
  fetch?: typeof fetch
}): AgentSigner {
  let directory: Promise<PublicPlatform[]> | null = null
  const platforms = () => {
    directory ??= doFetch(`${verifierUrl.replace(/\/$/, '')}/v1/config`)
      .then((r) => {
        if (!r.ok) throw new Error(`OneHuman config returned ${r.status}`)
        return r.json() as Promise<{ platforms?: PublicPlatform[] }>
      })
      .then((config) => config.platforms ?? [])
    directory.catch(() => (directory = null))
    return directory
  }

  return {
    publicKeyHex: key.publicKeyHex,
    async signChallenge({ platformUrl, platformId, challenge }) {
      if (!/^[0-9a-f]{64}$/.test(challenge))
        throw new ChallengeRefused('That is not a OneHuman challenge.')
      const origin = URL.canParse(platformUrl) ? new URL(platformUrl).origin : null
      const listed = (await platforms()).find((p) => p.id === platformId)
      if (!origin || !listed || listed.origin !== origin) {
        throw new ChallengeRefused(
          `Refusing to sign: OneHuman doesn't list "${platformId}" at ${origin ?? platformUrl}. ` +
            'The site may be passing along a challenge meant for another platform.',
        )
      }
      const signature = await key.sign(signupMessage({ platformId, agentTokenId, challenge }))
      return { agentTokenId, challenge, signature }
    },
  }
}
