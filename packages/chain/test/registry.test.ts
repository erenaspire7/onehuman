import { describe, expect, it } from 'vitest'
import { createRegistryClient, ED25519_KEY_NAMESPACE, RegistryError } from '../src/registry.ts'

const CONTRACTS = {
  cis8004_contract: { index: 12802, subindex: 0 },
  cis8004_module_ref: 'aa',
  cis8_contract: { index: 12801, subindex: 0 },
  cis8_module_ref: 'bb',
}
const KEY = {
  namespace: ED25519_KEY_NAMESPACE,
  keyType: 'ed25519' as const,
  publicKeyHex: 'ab'.repeat(32),
}

// A fake registry service: maps tool names to the JSON text it returns.
function fakeRegistry(tools: Record<string, (args: Record<string, unknown>) => unknown>) {
  const calls: { tool: string; args: Record<string, unknown> }[] = []
  const fetch = (async (_url: string, init: RequestInit) => {
    const { params } = JSON.parse(String(init.body))
    calls.push({ tool: params.name, args: params.arguments })
    const handler = tools[params.name]
    const text = JSON.stringify(handler ? handler(params.arguments) : null)
    return new Response(
      JSON.stringify({ result: { content: [{ type: 'text', text }], isError: false } }),
    )
  }) as typeof globalThis.fetch
  return { client: createRegistryClient({ network: 'testnet', fetch }), calls }
}

function agentWith(reference: unknown, status = 'Active') {
  return {
    contract_info: () => CONTRACTS,
    agent_of: () => ({
      token_id: '995',
      owner_account: 'owner',
      status,
      external_reference: reference,
    }),
  }
}

describe('registry client', () => {
  it('reads an agent and the key its owner linked through CIS-8', async () => {
    const { client, calls } = fakeRegistry(
      agentWith({
        kind: 'Cis8',
        contract_address: { index: 12801, subindex: 0 },
        key: { namespace: KEY.namespace, key_type: 'ed25519', public_key_hex: 'AB'.repeat(32) },
      }),
    )
    expect(await client.agent('995')).toEqual({
      tokenId: '995',
      ownerAccount: 'owner',
      active: true,
      linkedKey: KEY,
    })
    expect(calls[0]?.args.network).toBe('testnet')
  })

  it('ignores a key linked through a contract other than the registry’s CIS-8', async () => {
    const { client } = fakeRegistry(
      agentWith({
        kind: 'Cis8',
        contract_address: { index: 666, subindex: 0 },
        key: { namespace: KEY.namespace, key_type: 'ed25519', public_key_hex: KEY.publicKeyHex },
      }),
    )
    expect((await client.agent('995'))?.linkedKey).toBeNull()
  })

  it('reports inactive agents, missing agents and nonsense ids', async () => {
    const { client, calls } = fakeRegistry(agentWith(null, 'Revoked'))
    expect(await client.agent('995')).toMatchObject({ active: false, linkedKey: null })
    expect(await fakeRegistry({}).client.agent('995')).toBeNull()
    expect(await client.agent('99; drop')).toBeNull()
    expect(calls.filter((c) => c.tool === 'agent_of')).toHaveLength(1)
  })

  it('only trusts active key registrations', async () => {
    const active = fakeRegistry({ owner_of_key: () => ({ owner: 'owner', status: 'Active' }) })
    const revoked = fakeRegistry({ owner_of_key: () => ({ owner: 'owner', status: 'Revoked' }) })
    expect(await active.client.keyOwner(KEY)).toBe('owner')
    expect(await revoked.client.keyOwner(KEY)).toBeNull()
    expect(await fakeRegistry({}).client.keyOwner(KEY)).toBeNull()
  })

  it('refuses registration bytes without the CIS-8 prefix', async () => {
    const good = new TextEncoder().encode('CIS-8/v1/canonical' + 'x'.repeat(10))
    const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')
    const ok = fakeRegistry({ build_cis8_canonical_bytes: () => ({ bytes_hex: hex(good) }) })
    expect(await ok.client.registrationBytes({ key: KEY, ownerAccount: 'owner' })).toEqual(good)

    const sneaky = new TextEncoder().encode('onehuman/agent-signup/v1\nnimbus')
    const bad = fakeRegistry({ build_cis8_canonical_bytes: () => ({ bytes_hex: hex(sneaky) }) })
    await expect(bad.client.registrationBytes({ key: KEY, ownerAccount: 'owner' })).rejects.toThrow(
      RegistryError,
    )
  })

  it('links keys through the registry’s own CIS-8 contract', async () => {
    const { client, calls } = fakeRegistry({
      contract_info: () => CONTRACTS,
      build_set_external_reference: () => ({
        contract_address: { index: 12802, subindex: 0 },
        receive_name: 'cis8004.setExternalReference',
        parameter_json: {},
        suggested_energy: 5000,
      }),
    })
    const tx = await client.buildLinkKey({ tokenId: '995', key: KEY, sender: 'owner' })
    expect(tx.receiveName).toBe('cis8004.setExternalReference')
    const args = calls.find((c) => c.tool === 'build_set_external_reference')?.args
    expect(args?.external_reference).toMatchObject({
      kind: 'Cis8',
      contract_address: { index: 12801 },
    })
  })

  it('registers a new agent with its key linked, and lists an owner’s agents', async () => {
    const { client, calls } = fakeRegistry({
      contract_info: () => CONTRACTS,
      build_register: () => ({
        contract_address: { index: 12802, subindex: 0 },
        receive_name: 'CIS-8004.register',
        parameter_json: {},
        suggested_energy: 9000,
      }),
      agents_by_owner: () => ({ agents: [{ token_id: 995 }, { token_id: 1201 }] }),
    })
    expect((await client.buildRegisterAgent({ key: KEY, sender: 'owner' })).receiveName).toBe(
      'CIS-8004.register',
    )
    const args = calls.find((c) => c.tool === 'build_register')?.args
    expect(args?.external_reference).toMatchObject({
      kind: 'Cis8',
      contract_address: { index: 12801 },
    })
    expect(await client.agentsByOwner('owner')).toEqual(['995', '1201'])
  })

  it('turns service errors into RegistryError', async () => {
    const fetch = (async () =>
      new Response(
        JSON.stringify({ result: { isError: true, content: [{ text: 'boom' }] } }),
      )) as typeof globalThis.fetch
    const client = createRegistryClient({ network: 'testnet', fetch })
    await expect(client.keyOwner(KEY)).rejects.toThrow(/boom/)
  })
})
