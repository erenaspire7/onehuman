import { describe, expect, it } from 'vitest'
import {
  CHALLENGE_TTL_MS,
  createChallenge,
  generateAgentKey,
  importAgentKey,
  signupMessage,
  verifyAgentSignature,
} from './agent-proof.ts'

const claim = { platformId: 'nimbus', agentTokenId: '995', challenge: 'c'.repeat(64) }

describe('agent sign-up proofs', () => {
  it('accepts a signature from the agent key', async () => {
    const key = await generateAgentKey()
    const message = signupMessage(claim)
    expect(await verifyAgentSignature(key.publicKeyHex, message, await key.sign(message))).toBe(
      true,
    )
  })

  it('rejects a signature made for another platform, agent or challenge', async () => {
    const key = await generateAgentKey()
    const signature = await key.sign(signupMessage(claim))
    for (const other of [
      { ...claim, platformId: 'quill' },
      { ...claim, agentTokenId: '996' },
      { ...claim, challenge: 'd'.repeat(64) },
    ]) {
      expect(await verifyAgentSignature(key.publicKeyHex, signupMessage(other), signature)).toBe(
        false,
      )
    }
  })

  it('rejects a signature from a different key', async () => {
    const [agent, impostor] = await Promise.all([generateAgentKey(), generateAgentKey()])
    const message = signupMessage(claim)
    expect(
      await verifyAgentSignature(agent.publicKeyHex, message, await impostor.sign(message)),
    ).toBe(false)
  })

  it('returns false rather than throwing on malformed input', async () => {
    const key = await generateAgentKey()
    const message = signupMessage(claim)
    const signature = await key.sign(message)
    expect(await verifyAgentSignature('zz', message, signature)).toBe(false)
    expect(await verifyAgentSignature(key.publicKeyHex, message, 'abc')).toBe(false)
    expect(await verifyAgentSignature(key.publicKeyHex.slice(2), message, signature)).toBe(false)
  })

  it('keeps the same public key after export and import', async () => {
    const key = await generateAgentKey()
    const restored = await importAgentKey(new Uint8Array(await key.exportPrivateKey()))
    expect(restored.publicKeyHex).toBe(key.publicKeyHex)
    const message = signupMessage(claim)
    expect(
      await verifyAgentSignature(key.publicKeyHex, message, await restored.sign(message)),
    ).toBe(true)
  })

  it('creates unique challenges that expire after five minutes', () => {
    const a = createChallenge('nimbus', 1000)
    const b = createChallenge('nimbus', 1000)
    expect(a.challenge).toMatch(/^[0-9a-f]{64}$/)
    expect(a.challenge).not.toBe(b.challenge)
    expect(a.expiresAt).toBe(1000 + CHALLENGE_TTL_MS)
  })
})
