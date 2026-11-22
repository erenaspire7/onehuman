import { describe, expect, it } from 'vitest'
import { createIdentityCodes, normalizeDocument } from './identity.ts'

const secret = (fill: number) => new Uint8Array(32).fill(fill)

describe('identity codes', () => {
  it('gives the same person the same code, however the document is formatted', async () => {
    const codes = await createIdentityCodes(secret(1))
    const a = await codes.personCode({ issuer: 'dk', documentNumber: 'AB 12-345' })
    const b = await codes.personCode({ issuer: 'DK', documentNumber: 'ab12345' })
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })

  it('gives different documents different codes', async () => {
    const codes = await createIdentityCodes(secret(1))
    const a = await codes.personCode({ issuer: 'DK', documentNumber: '12345' })
    const b = await codes.personCode({ issuer: 'DK', documentNumber: '67890' })
    const c = await codes.personCode({ issuer: 'SE', documentNumber: '12345' })
    expect(new Set([a, b, c]).size).toBe(3)
  })

  it("doesn't let the issuer and number run together", async () => {
    const codes = await createIdentityCodes(secret(1))
    const a = await codes.personCode({ issuer: 'AB', documentNumber: '1234' })
    const b = await codes.personCode({ issuer: 'A', documentNumber: 'B1234' })
    expect(a).not.toBe(b)
  })

  it('gives each platform its own stable code for a person', async () => {
    const codes = await createIdentityCodes(secret(1))
    const person = await codes.personCode({ issuer: 'DK', documentNumber: '12345' })
    const nimbus = await codes.platformIdentifier('nimbus', person)
    expect(await codes.platformIdentifier('nimbus', person)).toBe(nimbus)
    expect(await codes.platformIdentifier('quill', person)).not.toBe(nimbus)
    expect(nimbus).not.toBe(person)
  })

  it('depends on the master secret, so codes cannot be recomputed without it', async () => {
    const doc = { issuer: 'DK', documentNumber: '12345' }
    const a = await (await createIdentityCodes(secret(1))).personCode(doc)
    const b = await (await createIdentityCodes(secret(2))).personCode(doc)
    expect(a).not.toBe(b)
  })

  it('refuses a short secret and an empty document', async () => {
    await expect(createIdentityCodes(new Uint8Array(16))).rejects.toThrow(/32 bytes/)
    const codes = await createIdentityCodes(secret(1))
    await expect(codes.personCode({ issuer: 'DK', documentNumber: ' ' })).rejects.toThrow(
      /required/,
    )
  })

  it('normalizes width, case, spaces and dashes', () => {
    expect(normalizeDocument({ issuer: ' dk ', documentNumber: 'ａｂ-1 2' })).toEqual({
      issuer: 'DK',
      documentNumber: 'AB12',
    })
  })
})
