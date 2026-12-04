import { buildAccountSigner, ConcordiumGRPCWebClient } from '@concordium/web-sdk'
import { createProofChecker } from './proofs.ts'
import { createSponsor } from './sponsor.ts'
import { createRegistryClient, type NetworkName } from './registry.ts'

export * from './registry.ts'
export * from './proofs.ts'
export * from './sponsor.ts'

export interface ChainConfig {
  network: NetworkName
  /** A node's gRPC-web endpoint, such as https://grpc.testnet.concordium.com. */
  nodeUrl?: string
  nodePort?: number
  registryUrl?: string
  /** Identity provider indexes whose credentials OneHuman accepts. */
  identityProviders: number[]
  /** The account that pays for request anchors, and its signing key (hex). */
  anchor?: { account: string; signKey: string }
}

const DEFAULT_NODES: Record<NetworkName, string> = {
  testnet: 'https://grpc.testnet.concordium.com',
  mainnet: 'https://grpc.mainnet.concordium.software',
}

/** Wires the registry and proof checks to a node. gRPC-web over fetch, so it runs in Workers too. */
export function createChain(config: ChainConfig) {
  const grpc = new ConcordiumGRPCWebClient(
    config.nodeUrl ?? DEFAULT_NODES[config.network],
    config.nodePort ?? 20000,
    { timeout: 30_000 },
  )
  // The anchor account also sponsors the person's registry transactions.
  const sponsor =
    config.anchor &&
    createSponsor({
      grpc,
      account: config.anchor.account,
      signer: buildAccountSigner(config.anchor.signKey),
    })
  return {
    grpc,
    sponsor,
    registry: createRegistryClient({ network: config.network, url: config.registryUrl }),
    proofs: createProofChecker({
      grpc,
      network: config.network,
      identityProviders: config.identityProviders,
      anchor: config.anchor && {
        account: config.anchor.account,
        signer: buildAccountSigner(config.anchor.signKey),
      },
    }),
  }
}

export type Chain = ReturnType<typeof createChain>
