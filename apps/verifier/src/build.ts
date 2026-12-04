// Assembles the verifier from its config and a store. Shared by every runtime entry point.
import { createChain } from '@onehuman/chain'
import { createIdentityCodes } from '@onehuman/core'
import type { VerifierConfig } from './config.ts'
import { createApp } from './http.ts'
import { createVerifier } from './service.ts'
import type { Store } from './store.ts'

/** The verifier with its HTTP app, the chain it runs on, and the sponsor (when an anchor is set). */
export async function buildVerifier(
  config: VerifierConfig,
  store: Store,
  options: Pick<Parameters<typeof createVerifier>[0], 'onPresentationAccepted'> = {},
) {
  const chain = createChain({
    network: config.network,
    identityProviders: config.identityProviders,
    anchor: config.anchor,
    nodeUrl: config.nodeUrl,
    registryUrl: config.registryUrl,
  })
  const verifier = createVerifier({
    registry: chain.registry,
    proofs: chain.proofs,
    codes: await createIdentityCodes(config.masterSecret),
    store,
    platforms: config.platforms,
    approvalUrl: `${config.webOrigin}/approve`,
    resourceId: config.webOrigin,
    ...options,
  })
  const app = createApp({
    verifier,
    platformKeys: config.platformKeys,
    adminKey: config.adminKey,
    webOrigin: config.webOrigin,
    publicConfig: {
      network: config.network,
      identityProviders: config.identityProviders,
      platforms: [...config.platforms.values()],
    },
  })
  return { app, verifier, chain }
}

export async function buildApp(
  config: VerifierConfig,
  store: Store,
  options: Pick<Parameters<typeof createVerifier>[0], 'onPresentationAccepted'> = {},
) {
  return (await buildVerifier(config, store, options)).app
}
