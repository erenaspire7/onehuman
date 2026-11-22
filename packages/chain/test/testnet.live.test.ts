// Runs against Concordium testnet and the hosted registry: `pnpm --filter @onehuman/chain test:live`.
// The fixture is a real approval through the OneHuman approval page: the Concordium browser
// wallet's presentation with the request context it answered, made with a testnet test identity
// (document 67890, issuer DK) on the account that owns agent #1417.
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/wallet-approval.json'
import { createChain, ED25519_KEY_NAMESPACE } from '../src/index.ts'

const chain = createChain({ network: 'testnet', identityProviders: [0] })
const { presentation, context: issued } = fixture
const clone = () => structuredClone(presentation) as typeof presentation

describe('testnet', { timeout: 60_000 }, () => {
  it('checks a real wallet presentation and finds its account', async () => {
    const result = await chain.proofs.checkPresentation(presentation, issued)
    expect(result).toMatchObject({
      ok: true,
      document: { issuer: 'DK', documentNumber: '67890' },
      identityProvider: 0,
    })
    if (result.ok) expect(result.account).toBe('4br2sLg5y6YQz4gaEduKT6MLmvJQTCpBKrLYhzkzp5Vq97js9U')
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
    const agent = await chain.registry.agent('1417')
    expect(agent).toMatchObject({ tokenId: '1417', active: true })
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
