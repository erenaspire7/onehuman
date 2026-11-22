// Reads the verifier's settings from the environment. Every runtime (Node now, Workers later)
// passes its environment here, so settings are validated in one place.
import { fromHex } from '@onehuman/core'
import type { NetworkName } from '@onehuman/chain'
import type { Platform } from './service.ts'

export interface VerifierConfig {
  network: NetworkName
  identityProviders: number[]
  masterSecret: Uint8Array<ArrayBuffer>
  adminKey: string
  platforms: Map<string, Platform>
  platformKeys: Map<string, string>
  webOrigin: string
  anchor?: { account: string; signKey: string }
  nodeUrl?: string
  registryUrl?: string
}

export class ConfigError extends Error {}

/**
 * PLATFORMS is a comma-separated list of id|name|origin|apiKey, such as
 * "nimbus|Nimbus|http://localhost:5176|sk_...,quill|Quill|http://localhost:5177|sk_...".
 */
export function readConfig(env: Record<string, string | undefined>): VerifierConfig {
  const required = (name: string) => {
    const value = env[name]?.trim()
    if (!value)
      throw new ConfigError(
        `${name} is not set. Run "pnpm --filter @onehuman/verifier run env:init".`,
      )
    return value
  }

  const network = (env.NETWORK ?? 'testnet') as NetworkName
  if (network !== 'testnet' && network !== 'mainnet')
    throw new ConfigError('NETWORK must be testnet or mainnet.')

  const masterSecret = fromHex(required('MASTER_SECRET'))
  if (!masterSecret || masterSecret.length < 32)
    throw new ConfigError('MASTER_SECRET must be at least 32 bytes of hex.')

  const platforms = new Map<string, Platform>()
  const platformKeys = new Map<string, string>()
  for (const entry of required('PLATFORMS').split(',')) {
    const [id, name, origin, apiKey] = entry.split('|').map((part) => part.trim())
    if (!id || !name || !origin || !apiKey || !/^[a-z0-9-]+$/.test(id) || !URL.canParse(origin)) {
      throw new ConfigError(`Bad PLATFORMS entry "${entry}". Use id|name|origin|apiKey.`)
    }
    platforms.set(id, { id, name, origin: new URL(origin).origin })
    platformKeys.set(apiKey, id)
  }

  const identityProviders = (env.IDENTITY_PROVIDERS ?? '0').split(',').map((v) => Number(v.trim()))
  if (identityProviders.some((v) => !Number.isInteger(v) || v < 0)) {
    throw new ConfigError('IDENTITY_PROVIDERS must be a comma-separated list of indexes.')
  }

  const anchorAccount = env.ANCHOR_ACCOUNT?.trim()
  const anchorKey = env.ANCHOR_SIGN_KEY?.trim()

  return {
    network,
    identityProviders,
    masterSecret,
    adminKey: required('ADMIN_KEY'),
    platforms,
    platformKeys,
    webOrigin: (env.WEB_ORIGIN ?? 'http://localhost:5173').replace(/\/$/, ''),
    anchor: anchorAccount && anchorKey ? { account: anchorAccount, signKey: anchorKey } : undefined,
    nodeUrl: env.NODE_URL,
    registryUrl: env.REGISTRY_URL,
  }
}
