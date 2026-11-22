import { describe, expect, it } from 'vitest'
import { identityClaims, requestContext } from '../src/proofs.ts'

describe('proof requests', () => {
  it('asks for an account-based reveal of the document number and issuer only', () => {
    const claims = identityClaims('testnet', [0, 1])
    expect(claims).toHaveLength(1)
    expect(claims[0]?.source).toEqual(['accountCredential'])
    expect(claims[0]?.statements).toEqual([
      { type: 'RevealAttribute', attributeTag: 'idDocNo' },
      { type: 'RevealAttribute', attributeTag: 'idDocIssuer' },
    ])
    expect(claims[0]?.issuers.map((i) => i.index)).toEqual([0, 1])
  })

  it('binds the request to a nonce, session and site, and asks for the block hash', () => {
    const context = requestContext({
      nonce: 'ab'.repeat(32),
      connectionId: 'session-1',
      resourceId: 'https://onehuman.test',
      purpose: 'Approve agent #995 on Nimbus',
    })
    expect(context.given.map((g) => g.label)).toEqual([
      'Nonce',
      'ConnectionID',
      'ResourceID',
      'ContextString',
    ])
    expect(context.requested).toEqual(['BlockHash'])
  })

  it('refuses a short nonce and an empty issuer list', () => {
    expect(() =>
      requestContext({ nonce: 'ab', connectionId: 's', resourceId: 'r', purpose: 'p' }),
    ).toThrow(/32 bytes/)
    expect(() => identityClaims('testnet', [])).toThrow(/identity provider/)
  })
})
