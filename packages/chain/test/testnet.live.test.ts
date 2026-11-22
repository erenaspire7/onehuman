// Runs against Concordium testnet and the hosted registry: `pnpm --filter @onehuman/chain test:live`.
// The fixture is a real presentation from the Concordium browser wallet, made with a test
// identity (document 12345, issuer DK) on account 3MCn….
import { describe, expect, it } from 'vitest'
import presentation from './fixtures/wallet-presentation.json'
import { createChain, ED25519_KEY_NAMESPACE } from '../src/index.ts'

const chain = createChain({ network: 'testnet', identityProviders: [0] })
const issued = {
  nonce: '923b3ef92e03df0578e0049a76950027ba1a4f64a22f6186c642b728c83a2e20',
  connectionId: '64d950a7-72ff-4ad4-830d-ba1da00a26ad',
  resourceId: 'http://localhost:5174',
  purpose: 'OneHuman wallet reveal spike',
}
const clone = () => structuredClone(presentation) as typeof presentation

describe('testnet', { timeout: 60_000 }, () => {
  it('checks a real wallet presentation and finds its account', async () => {
    const result = await chain.proofs.checkPresentation(presentation, issued)
    expect(result).toMatchObject({
      ok: true,
      document: { issuer: 'DK', documentNumber: '12345' },
      identityProvider: 0,
    })
    if (result.ok) expect(result.account).toMatch(/^3MCn/)
  })

  it('rejects it for a different session', async () => {
    const result = await chain.proofs.checkPresentation(presentation, {
      ...issued,
      connectionId: 'other',
    })
    expect(result).toMatchObject({ ok: false, reason: 'context_mismatch' })
  })

  it('rejects a tampered document number', async () => {
    const tampered = clone()
    const statement = tampered.verifiableCredential[0]!.credentialSubject.statement[0]!
    statement.attributeValue = '99999'
    const result = await chain.proofs.checkPresentation(tampered, issued)
    expect(result).toMatchObject({ ok: false, reason: 'invalid_proof' })
  })

  it('rejects an identity provider OneHuman does not accept', async () => {
    const strict = createChain({ network: 'testnet', identityProviders: [1] })
    const result = await strict.proofs.checkPresentation(presentation, issued)
    expect(result).toMatchObject({ ok: false, reason: 'issuer_not_allowed' })
  })

  it('rejects garbage', async () => {
    expect(await chain.proofs.checkPresentation({ hello: 1 }, issued)).toMatchObject({
      ok: false,
      reason: 'malformed',
    })
  })

  it('reads a registered agent and its linked key from the registry', async () => {
    const agent = await chain.registry.agent('995')
    expect(agent).toMatchObject({ tokenId: '995', active: true })
    expect(agent?.linkedKey?.namespace).toBe(ED25519_KEY_NAMESPACE)
    expect(await chain.registry.keyOwner(agent!.linkedKey!)).toBe(agent?.ownerAccount)
  })
})

// Costs one RegisterData transaction (about a cent of test CCD), so it only runs when an anchor
// account is configured: ANCHOR_ACCOUNT and ANCHOR_SIGN_KEY.
const anchorAccount = process.env.ANCHOR_ACCOUNT
const anchorKey = process.env.ANCHOR_SIGN_KEY
describe.skipIf(!anchorAccount || !anchorKey)('testnet anchoring', { timeout: 180_000 }, () => {
  it('anchors a request the wallet can answer', async () => {
    const paying = createChain({
      network: 'testnet',
      identityProviders: [0],
      anchor: { account: anchorAccount!, signKey: anchorKey! },
    })
    const request = await paying.proofs.anchorRequest({
      ...issued,
      connectionId: 'live-anchor-test',
    })
    expect(request.type).toBe('ConcordiumVerificationRequestV1')
    expect(request.transactionRef).toMatch(/^[0-9a-f]{64}$/)
  })
})
