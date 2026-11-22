// The agent's own key on disk, and the link its owner opens to link that key in the Agent Registry.
import { createRegistryClient, ED25519_KEY_NAMESPACE, type NetworkName } from '@onehuman/chain'
import { generateAgentKey, importAgentKey, type AgentKey } from '@onehuman/core'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const PEM_LABEL = 'PRIVATE KEY'

/** Loads the agent's ed25519 key (PKCS#8 PEM), creating it on first run. */
export async function loadOrCreateAgentKey(
  path: string,
): Promise<{ key: AgentKey; created: boolean }> {
  const pem = await readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (pem) {
    const body = pem.replace(/-----[^-]+-----|\s/g, '')
    return {
      key: await importAgentKey(new Uint8Array(Buffer.from(body, 'base64'))),
      created: false,
    }
  }
  const key = await generateAgentKey()
  const der = Buffer.from(await key.exportPrivateKey()).toString('base64')
  const lines = der.match(/.{1,64}/g)?.join('\n') ?? der
  await mkdir(dirname(path), { recursive: true })
  // 'wx' refuses to overwrite, so a race can't replace a key that is already linked.
  await writeFile(path, `-----BEGIN ${PEM_LABEL}-----\n${lines}\n-----END ${PEM_LABEL}-----\n`, {
    flag: 'wx',
    mode: 0o600,
  })
  return { key, created: true }
}

/**
 * The website link where the owner links this key to the agent: two wallet transactions.
 * Returns null when the key is already linked and registered, so there's nothing to do.
 */
export async function setupLink({
  key,
  agentTokenId,
  network,
  webUrl,
}: {
  key: AgentKey
  agentTokenId: string
  network: NetworkName
  webUrl: string
}): Promise<string | null> {
  const registry = createRegistryClient({ network })
  const agent = await registry.agent(agentTokenId)
  if (!agent) throw new Error(`Agent #${agentTokenId} isn't in the ${network} Agent Registry.`)
  const externalKey = {
    namespace: ED25519_KEY_NAMESPACE,
    keyType: 'ed25519' as const,
    publicKeyHex: key.publicKeyHex,
  }
  const linked = agent.linkedKey?.publicKeyHex === key.publicKeyHex
  if (linked && (await registry.keyOwner(externalKey)) === agent.ownerAccount) return null

  // The registration proves the owner controls the key: the key signs bytes naming the owner.
  const bytes = await registry.registrationBytes({
    key: externalKey,
    ownerAccount: agent.ownerAccount,
  })
  const params = new URLSearchParams({
    agent: agentTokenId,
    key: key.publicKeyHex,
    sig: await key.signBytes(bytes),
  })
  return `${webUrl.replace(/\/$/, '')}/setup?${params}`
}

/** Where a key waits between `new-agent` and the owner registering the agent on /setup. */
export const newAgentKeyFile = (dataDir: string) => `${dataDir}agent-new.pem`

/**
 * A new agent's key starts life as agent-new.pem, before the agent has a number. Once the owner
 * has registered the agent, adopt that key as agent-<id>.pem, but only if the registry shows this
 * exact key linked to that agent, so a stray file can never become another agent's identity.
 */
export async function adoptNewAgentKey({
  dataDir,
  keyFile,
  agentTokenId,
  network,
  registry = createRegistryClient({ network }),
}: {
  dataDir: string
  keyFile: string
  agentTokenId: string
  network: NetworkName
  registry?: Pick<ReturnType<typeof createRegistryClient>, 'agent'>
}): Promise<boolean> {
  const pending = newAgentKeyFile(dataDir)
  const exists = (path: string) =>
    readFile(path).then(
      () => true,
      () => false,
    )
  if ((await exists(keyFile)) || !(await exists(pending))) return false
  const { key } = await loadOrCreateAgentKey(pending)
  const agent = await registry.agent(agentTokenId)
  if (agent?.linkedKey?.publicKeyHex !== key.publicKeyHex) return false
  await rename(pending, keyFile)
  return true
}

/** The owner's link to register a brand-new agent with this key already linked to it. */
export async function newAgentLink({
  key,
  ownerAccount,
  network,
  webUrl,
}: {
  key: AgentKey
  ownerAccount: string
  network: NetworkName
  webUrl: string
}): Promise<string> {
  const registry = createRegistryClient({ network })
  const externalKey = {
    namespace: ED25519_KEY_NAMESPACE,
    keyType: 'ed25519' as const,
    publicKeyHex: key.publicKeyHex,
  }
  const bytes = await registry.registrationBytes({ key: externalKey, ownerAccount })
  const params = new URLSearchParams({
    owner: ownerAccount,
    key: key.publicKeyHex,
    sig: await key.signBytes(bytes),
  })
  return `${webUrl.replace(/\/$/, '')}/setup?${params}`
}
