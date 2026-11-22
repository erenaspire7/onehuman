// How an agent proves it is the agent it claims to be. Its owner links an ed25519 key to the
// agent in the Concordium Agent Registry; at each sign-up the agent signs a one-time challenge
// that names the platform and the agent, so a signature can't be replayed elsewhere.
import { fromHex, randomHex, toHex, utf8 } from './bytes.ts'

export const CHALLENGE_TTL_MS = 5 * 60 * 1000

export interface SignupChallenge {
  challenge: string
  platformId: string
  expiresAt: number
}

export interface SignupClaim {
  platformId: string
  agentTokenId: string
  challenge: string
}

export function createChallenge(platformId: string, now: number): SignupChallenge {
  return { challenge: randomHex(32), platformId, expiresAt: now + CHALLENGE_TTL_MS }
}

/** The exact text the agent signs. Changing it breaks every deployed agent, so it is versioned. */
export function signupMessage({ platformId, agentTokenId, challenge }: SignupClaim): string {
  return ['onehuman/agent-signup/v1', platformId, agentTokenId, challenge].join('\n')
}

export async function verifyAgentSignature(
  publicKeyHex: string,
  message: string,
  signatureHex: string,
): Promise<boolean> {
  const publicKey = fromHex(publicKeyHex)
  const signature = fromHex(signatureHex)
  if (publicKey?.length !== 32 || signature?.length !== 64) return false
  try {
    const key = await crypto.subtle.importKey('raw', publicKey, 'Ed25519', false, ['verify'])
    return await crypto.subtle.verify('Ed25519', key, signature, utf8(message))
  } catch {
    return false
  }
}

export interface AgentKey {
  publicKeyHex: string
  sign(message: string): Promise<string>
  /** Signs raw bytes, such as the Agent Registry's key-registration bytes. */
  signBytes(bytes: Uint8Array<ArrayBuffer>): Promise<string>
  /** PKCS#8, for saving the key between runs. */
  exportPrivateKey(): Promise<Uint8Array>
}

// Casts keep this typing under both the DOM's and Cloudflare Workers' Web Crypto definitions.
const exportBytes = async (format: 'raw' | 'pkcs8', key: CryptoKey) =>
  new Uint8Array((await crypto.subtle.exportKey(format, key)) as ArrayBuffer)

async function fromKeyPair(privateKey: CryptoKey, publicKey: CryptoKey): Promise<AgentKey> {
  const publicKeyHex = toHex(await exportBytes('raw', publicKey))
  return {
    publicKeyHex,
    async sign(message) {
      return toHex(new Uint8Array(await crypto.subtle.sign('Ed25519', privateKey, utf8(message))))
    },
    async signBytes(bytes) {
      return toHex(new Uint8Array(await crypto.subtle.sign('Ed25519', privateKey, bytes)))
    },
    async exportPrivateKey() {
      return exportBytes('pkcs8', privateKey)
    },
  }
}

export async function generateAgentKey(): Promise<AgentKey> {
  const pair = (await crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  return fromKeyPair(pair.privateKey, pair.publicKey)
}

export async function importAgentKey(pkcs8: Uint8Array<ArrayBuffer>): Promise<AgentKey> {
  const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', true, ['sign'])
  // Web Crypto can't derive the public half directly, so take it from the JWK form.
  const jwk = (await crypto.subtle.exportKey('jwk', privateKey)) as JsonWebKey
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
    'Ed25519',
    true,
    ['verify'],
  )
  return fromKeyPair(privateKey, publicKey)
}
