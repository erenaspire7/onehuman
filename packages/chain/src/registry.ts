// Reads the Concordium Agent Registry (CIS-8004 agents, CIS-8 external keys) through
// Concordium's hosted registry MCP service, over plain JSON-RPC so it runs anywhere fetch does.
//
// Trust note: this trusts the hosted service to report contract state faithfully. Reading the
// contracts through our own node would remove that dependency; the interface stays the same.

import { fromHex } from '@onehuman/core'

export type NetworkName = 'testnet' | 'mainnet'

export interface ExternalKey {
  namespace: string
  keyType: 'ed25519'
  publicKeyHex: string
}

export interface RegistryAgent {
  tokenId: string
  ownerAccount: string
  active: boolean
  /** The key the owner linked to this agent, if it points at the registry's own CIS-8 contract. */
  linkedKey: ExternalKey | null
}

export interface RegistryContracts {
  agents: { index: number; subindex: number; moduleRef: string }
  keys: { index: number; subindex: number; moduleRef: string }
}

/** The unsigned transaction a wallet should send, as the registry service builds it. */
export interface RegistryTransaction {
  contractAddress: { index: number; subindex: number }
  receiveName: string
  parameterJson: unknown
  suggestedEnergy: number
}

export interface RegistryClient {
  contracts(): Promise<RegistryContracts>
  agent(tokenId: string): Promise<RegistryAgent | null>
  /** The account that registered this key, or null if nobody has, or it was revoked. */
  keyOwner(key: ExternalKey): Promise<string | null>
  /**
   * The exact bytes the agent key must sign to prove the owner controls it. Checked to carry the
   * CIS-8 prefix, so the service can't get the key to sign anything else (such as a sign-up).
   */
  registrationBytes(input: {
    key: ExternalKey
    ownerAccount: string
  }): Promise<Uint8Array<ArrayBuffer>>
  buildRegisterKey(input: {
    key: ExternalKey
    signatureHex: string
    sender: string
  }): Promise<RegistryTransaction>
  buildLinkKey(input: {
    tokenId: string
    key: ExternalKey
    sender: string
  }): Promise<RegistryTransaction>
  /** Mints a new agent to the sender, with this key already linked to it. */
  buildRegisterAgent(input: { key: ExternalKey; sender: string }): Promise<RegistryTransaction>
  /** Token ids of every agent the account owns. */
  agentsByOwner(ownerAccount: string): Promise<string[]>
}

export const DEFAULT_REGISTRY_URL = 'https://agent-registry-mcp.concordium.com/mcp'

/** The namespace the registry's solana-ed25519 proof scheme expects for plain ed25519 keys. */
export const ED25519_KEY_NAMESPACE = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'

export class RegistryError extends Error {}

const CIS8_PREFIX = new TextEncoder().encode('CIS-8/v1/canonical')
const startsWith = (bytes: Uint8Array, prefix: Uint8Array) =>
  bytes.length > prefix.length && prefix.every((b, i) => bytes[i] === b)

interface WireKey {
  namespace: string
  key_type: string
  public_key_hex: string
}

const toWire = (key: ExternalKey): WireKey => ({
  namespace: key.namespace,
  key_type: key.keyType,
  public_key_hex: key.publicKeyHex.toLowerCase(),
})

export function createRegistryClient({
  network,
  url = DEFAULT_REGISTRY_URL,
  fetch: doFetch = fetch,
}: {
  network: NetworkName
  url?: string
  fetch?: typeof fetch
}): RegistryClient {
  let contractsPromise: Promise<RegistryContracts> | null = null

  async function call<T>(tool: string, args: Record<string, unknown>): Promise<T | null> {
    const response = await doFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: tool, arguments: { network, ...args } },
      }),
    })
    if (!response.ok)
      throw new RegistryError(`Registry ${tool} failed with HTTP ${response.status}`)
    const body = (await response.json()) as {
      result?: { isError?: boolean; content?: { text?: string }[] }
      error?: { message?: string }
    }
    const text = body.result?.content?.[0]?.text
    if (body.error || body.result?.isError || text === undefined) {
      throw new RegistryError(
        `Registry ${tool} failed: ${body.error?.message ?? text ?? 'no result'}`,
      )
    }
    return JSON.parse(text) as T | null
  }

  async function contracts(): Promise<RegistryContracts> {
    contractsPromise ??= call<{
      cis8004_contract: { index: number; subindex: number }
      cis8004_module_ref: string
      cis8_contract: { index: number; subindex: number }
      cis8_module_ref: string
    }>('contract_info', {}).then((info) => {
      if (!info) throw new RegistryError('Registry returned no contract info')
      return {
        agents: { ...info.cis8004_contract, moduleRef: info.cis8004_module_ref },
        keys: { ...info.cis8_contract, moduleRef: info.cis8_module_ref },
      }
    })
    contractsPromise.catch(() => (contractsPromise = null))
    return contractsPromise
  }

  async function build(tool: string, args: Record<string, unknown>): Promise<RegistryTransaction> {
    const tx = await call<{
      contract_address: { index: number; subindex: number }
      receive_name: string
      parameter_json: unknown
      suggested_energy: number
    }>(tool, args)
    if (!tx) throw new RegistryError(`Registry ${tool} returned nothing`)
    return {
      contractAddress: tx.contract_address,
      receiveName: tx.receive_name,
      parameterJson: tx.parameter_json,
      suggestedEnergy: tx.suggested_energy,
    }
  }

  return {
    contracts,

    async agent(tokenId) {
      if (!/^[0-9]+$/.test(tokenId)) return null
      const agent = await call<{
        token_id: string
        owner_account: string
        status: string
        external_reference?: {
          kind?: string
          contract_address?: { index: number; subindex: number }
          key?: WireKey
        } | null
      }>('agent_of', { token_id: tokenId })
      if (!agent) return null
      const { keys } = await contracts()
      const ref = agent.external_reference
      const linked =
        ref?.kind === 'Cis8' &&
        ref.contract_address?.index === keys.index &&
        ref.contract_address.subindex === keys.subindex &&
        ref.key?.key_type === 'ed25519'
      return {
        tokenId: agent.token_id,
        ownerAccount: agent.owner_account,
        active: agent.status === 'Active',
        linkedKey:
          linked && ref.key
            ? {
                namespace: ref.key.namespace,
                keyType: 'ed25519',
                publicKeyHex: ref.key.public_key_hex.toLowerCase(),
              }
            : null,
      }
    },

    async keyOwner(key) {
      const registration = await call<{ owner: string; status: string }>('owner_of_key', {
        external_key: toWire(key),
      })
      return registration?.status === 'Active' ? registration.owner : null
    },

    async registrationBytes({ key, ownerAccount }) {
      const result = await call<{ bytes_hex: string }>('build_cis8_canonical_bytes', {
        concordium_account: ownerAccount,
        external_namespace: key.namespace,
        external_key_namespace: key.namespace,
        external_key_type: key.keyType,
        external_public_key_hex: key.publicKeyHex.toLowerCase(),
        proof_scheme: 'solana-ed25519',
      })
      const bytes = result ? fromHex(result.bytes_hex) : null
      if (!bytes || !startsWith(bytes, CIS8_PREFIX)) {
        throw new RegistryError('Registry returned unexpected key-registration bytes')
      }
      return bytes
    },

    buildRegisterKey({ key, signatureHex, sender }) {
      return build('build_cis8_register', {
        external_key: toWire(key),
        proof: { scheme: 'solana-ed25519', signature_hex: signatureHex },
        sender,
      })
    },

    async buildRegisterAgent({ key, sender }) {
      const { keys } = await contracts()
      return build('build_register', {
        external_reference: {
          contract_address: { index: keys.index, subindex: keys.subindex },
          kind: 'Cis8',
          key: toWire(key),
        },
        sender,
      })
    },

    async agentsByOwner(ownerAccount) {
      const result = await call<{ agents?: { token_id: number | string }[] }>('agents_by_owner', {
        owner_account: ownerAccount,
      })
      return (result?.agents ?? []).map((a) => String(a.token_id))
    },

    async buildLinkKey({ tokenId, key, sender }) {
      const { keys } = await contracts()
      return build('build_set_external_reference', {
        token_id: tokenId,
        external_reference: {
          contract_address: { index: keys.index, subindex: keys.subindex },
          kind: 'Cis8',
          key: toWire(key),
        },
        sender,
      })
    },
  }
}
