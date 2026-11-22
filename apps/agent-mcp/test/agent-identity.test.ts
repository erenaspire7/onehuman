import { mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { adoptNewAgentKey, loadOrCreateAgentKey, newAgentKeyFile } from '../src/agent-identity.ts'

async function waitingKey() {
  const dir = (await mkdtemp(join(tmpdir(), 'onehuman-agent-'))) + '/'
  const { key } = await loadOrCreateAgentKey(newAgentKeyFile(dir))
  const registryLinking = (publicKeyHex: string | null) => ({
    agent: async (tokenId: string) => ({
      tokenId,
      ownerAccount: 'owner',
      active: true,
      linkedKey: publicKeyHex
        ? { namespace: 'n', keyType: 'ed25519' as const, publicKeyHex }
        : null,
    }),
  })
  return { dir, key, registryLinking }
}

describe('adopting a new agent key', () => {
  it('adopts the waiting key once the registry links it to the agent', async () => {
    const { dir, key, registryLinking } = await waitingKey()
    const keyFile = `${dir}agent-1201.pem`
    const adopted = await adoptNewAgentKey({
      dataDir: dir,
      keyFile,
      agentTokenId: '1201',
      network: 'testnet',
      registry: registryLinking(key.publicKeyHex),
    })
    expect(adopted).toBe(true)
    expect(await readdir(dir)).toEqual(['agent-1201.pem'])
    expect((await loadOrCreateAgentKey(keyFile)).key.publicKeyHex).toBe(key.publicKeyHex)
  })

  it('leaves it alone when the agent is linked to a different key', async () => {
    const { dir, registryLinking } = await waitingKey()
    const adopted = await adoptNewAgentKey({
      dataDir: dir,
      keyFile: `${dir}agent-995.pem`,
      agentTokenId: '995',
      network: 'testnet',
      registry: registryLinking('ab'.repeat(32)),
    })
    expect(adopted).toBe(false)
    expect(await readdir(dir)).toEqual(['agent-new.pem'])
  })
})
