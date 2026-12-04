import { describe, expect, it } from 'vitest'
import { generateAgentKey, signupMessage } from '@onehuman/core'
import { OWNER, setup } from './fakes.ts'

const HOUR = 60 * 60 * 1000

describe('agent sign-up', () => {
  it('opens a pending session with an approval link for a new agent', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const session = await t.signUp('nimbus', '995')
    expect(session).toMatchObject({ status: 'pending', identifier: null, agentTokenId: '995' })
    expect(session.approvalUrl).toBe(`http://web.test/approve/${session.id}`)
  })

  it('refuses an impostor who signs with a different key', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const impostor = await generateAgentKey()
    await expect(t.signUp('nimbus', '995', impostor)).rejects.toMatchObject({
      code: 'agent_not_authenticated',
    })
  })

  it('refuses a key the owner linked but never registered to themselves', async () => {
    const t = await setup()
    await t.registerAgent('995', OWNER, { register: false })
    await expect(t.signUp('nimbus', '995')).rejects.toMatchObject({
      code: 'agent_not_authenticated',
    })
  })

  it('needs the agent to exist, be active, and have a linked key', async () => {
    const t = await setup()
    await expect(t.signUp('nimbus', '404', await generateAgentKey())).rejects.toMatchObject({
      code: 'agent_not_found',
    })
    await t.registerAgent('1', OWNER, { link: false })
    await expect(t.signUp('nimbus', '1')).rejects.toMatchObject({ code: 'agent_key_missing' })
    await t.registerAgent('2')
    t.agents.get('2')!.active = false
    await expect(t.signUp('nimbus', '2')).rejects.toMatchObject({ code: 'agent_inactive' })
  })

  it('uses each challenge once, for its own platform, within five minutes', async () => {
    const t = await setup()
    const key = await t.registerAgent('995')
    const open = async (platformId: string, challenge: string) =>
      t.verifier.openSession(platformId, {
        agentTokenId: '995',
        challenge,
        signature: await key.sign(signupMessage({ platformId, agentTokenId: '995', challenge })),
      })

    const first = await t.verifier.createChallenge('nimbus')
    await open('nimbus', first.challenge)
    await expect(open('nimbus', first.challenge)).rejects.toMatchObject({
      code: 'challenge_invalid',
    })

    const other = await t.verifier.createChallenge('quill')
    await expect(open('nimbus', other.challenge)).rejects.toMatchObject({
      code: 'challenge_invalid',
    })

    const stale = await t.verifier.createChallenge('nimbus')
    t.advance(6 * 60 * 1000)
    await expect(open('nimbus', stale.challenge)).rejects.toMatchObject({
      code: 'challenge_invalid',
    })
  })
})

describe('approval', () => {
  it('verifies the session when the owner proves their ID', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    const view = await t.approve(id)
    expect(view).toMatchObject({
      status: 'verified',
      platform: { name: 'Nimbus' },
      ownerAccount: OWNER,
    })

    const seen = await t.verifier.getSession('nimbus', id)
    expect(seen).toMatchObject({ status: 'verified', verifiedBy: 'approval', approvalUrl: null })
    expect(seen.identifier).toMatch(/^[0-9a-f]{64}$/)
  })

  it('hands accepted presentations to the capture hook, and only those', async () => {
    const accepted: unknown[] = []
    const t = await setup({ onPresentationAccepted: (record) => accepted.push(record) })
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    await expect(t.approve(id, 'someone-else')).rejects.toMatchObject({ code: 'wrong_account' })
    expect(accepted).toHaveLength(0)
    await t.approve(id)
    expect(accepted).toHaveLength(1)
    await t.registerAgent('996', 'second-owner')
    const second = await t.signUp('nimbus', '996')
    await t.verifier.issueRequest(second.id)
    await expect(
      t.verifier.submitPresentation(second.id, { nonce: 'wrong', connectionId: second.id }),
    ).rejects.toMatchObject({ code: 'proof_context_mismatch' })
    expect(accepted).toHaveLength(1)
    expect(accepted[0]).toMatchObject({
      context: { connectionId: id, resourceId: 'http://web.test' },
    })
  })

  it('anchors one request per approval, however often the page asks', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    const [a, b] = await Promise.all([t.verifier.issueRequest(id), t.verifier.issueRequest(id)])
    expect(b).toEqual(a)
    expect(await t.verifier.issueRequest(id)).toEqual(a)
    expect(t.anchored).toHaveLength(1)
    expect(t.anchored[0]).toMatchObject({ connectionId: id, resourceId: 'http://web.test' })
    expect(t.anchored[0]?.purpose).toContain('Nimbus')
  })

  it('rejects a proof from an account that does not own the agent', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    await expect(t.approve(id, 'someone-else')).rejects.toMatchObject({ code: 'wrong_account' })
    expect((await t.verifier.approvalView(id)).status).toBe('pending')
  })

  it('rejects a proof made for another session', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const a = await t.signUp('nimbus', '995')
    const b = await t.signUp('nimbus', '995')
    await t.verifier.issueRequest(a.id)
    await t.verifier.issueRequest(b.id)
    const sessionA = await t.store.getSession(a.id)
    const proofForA = {
      account: OWNER,
      document: { issuer: 'DK', documentNumber: '1' },
      nonce: sessionA!.request!.nonce,
      connectionId: a.id,
    }
    await expect(t.verifier.submitPresentation(b.id, proofForA)).rejects.toMatchObject({
      code: 'proof_context_mismatch',
    })
  })

  it('refuses if the agent changed hands while waiting', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    t.agents.get('995')!.ownerAccount = 'new-owner'
    await expect(t.approve(id)).rejects.toMatchObject({ code: 'owner_changed' })
  })

  it('needs a request first, and closes once verified', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    await expect(t.verifier.submitPresentation(id, {})).rejects.toMatchObject({
      code: 'request_not_issued',
    })
    await t.approve(id)
    await expect(t.verifier.issueRequest(id)).rejects.toMatchObject({ code: 'session_closed' })
  })

  it('expires after a day without approval', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    t.advance(25 * HOUR)
    expect((await t.verifier.getSession('nimbus', id)).status).toBe('expired')
    await expect(t.verifier.issueRequest(id)).rejects.toMatchObject({ code: 'session_expired' })
  })

  it("doesn't show a platform another platform's sessions", async () => {
    const t = await setup()
    await t.registerAgent('995')
    const { id } = await t.signUp('nimbus', '995')
    await expect(t.verifier.getSession('quill', id)).rejects.toMatchObject({
      code: 'session_not_found',
    })
  })
})

describe('passes', () => {
  it('upgrades the agent on other platforms instantly, with a different code each', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const nimbus = await t.signUp('nimbus', '995')
    await t.approve(nimbus.id)

    const quill = await t.signUp('quill', '995')
    expect(quill).toMatchObject({ status: 'verified', verifiedBy: 'pass', approvalUrl: null })
    const nimbusCode = (await t.verifier.getSession('nimbus', nimbus.id)).identifier
    expect(quill.identifier).not.toBe(nimbusCode)
  })

  it('gives the same person the same code on a platform, whichever agent or account they use', async () => {
    const t = await setup()
    await t.registerAgent('995')
    await t.registerAgent('996', 'second-account')
    const first = await t.signUp('nimbus', '995')
    const second = await t.signUp('nimbus', '996')
    await t.approve(first.id)
    await t.approve(second.id, 'second-account')
    const a = await t.verifier.getSession('nimbus', first.id)
    const b = await t.verifier.getSession('nimbus', second.id)
    expect(a.identifier).toBe(b.identifier)
  })

  it('stops after the platform limit, then asks the human again', async () => {
    const t = await setup()
    await t.registerAgent('995')
    await t.approve((await t.signUp('nimbus', '995')).id)
    expect((await t.signUp('quill', '995')).status).toBe('verified')
    expect((await t.signUp('atlas', '995')).status).toBe('pending')
  })

  it('is dropped when the agent changes hands', async () => {
    const t = await setup()
    await t.registerAgent('995')
    await t.approve((await t.signUp('nimbus', '995')).id)
    const key = await t.registerAgent('995', 'new-owner')
    expect((await t.signUp('quill', '995', key)).status).toBe('pending')
    expect(await t.store.getPass('995')).toBeNull()
  })

  it('can be revoked', async () => {
    const t = await setup()
    await t.registerAgent('995')
    await t.approve((await t.signUp('nimbus', '995')).id)
    expect(await t.verifier.revokePass('995')).toBe(true)
    expect((await t.signUp('quill', '995')).status).toBe('pending')
    expect(await t.verifier.revokePass('995')).toBe(false)
  })
})

describe('vouching at setup', () => {
  it('keeps a pass, so the first sign-up on any platform is verified at once', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const opened = await t.verifier.openSetupSession('995')
    expect(opened).not.toBeNull()
    const view = await t.approve(opened!.id)
    expect(view).toMatchObject({
      kind: 'setup',
      status: 'verified',
      platform: { name: 'OneHuman' },
    })

    const nimbus = await t.signUp('nimbus', '995')
    expect(nimbus).toMatchObject({ status: 'verified', verifiedBy: 'pass', approvalUrl: null })
    expect(nimbus.identifier).toMatch(/^[0-9a-f]{64}$/)
    const quill = await t.signUp('quill', '995')
    expect(quill.identifier).not.toBe(nimbus.identifier)
  })

  it('has nothing to approve once the owner has vouched', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const opened = await t.verifier.openSetupSession('995')
    await t.approve(opened!.id)
    expect(await t.verifier.openSetupSession('995')).toBeNull()
  })

  it('is never visible to platforms', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const opened = await t.verifier.openSetupSession('995')
    await expect(t.verifier.getSession('nimbus', opened!.id)).rejects.toMatchObject({
      code: 'session_not_found',
    })
  })
})

describe('the owner view', () => {
  it('shows whether the owner vouched and where the agent signed up, without codes', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const opened = await t.verifier.openSetupSession('995')
    await t.approve(opened!.id)
    await t.signUp('nimbus', '995')
    await t.signUp('quill', '995')
    const view = await t.verifier.ownerView('995', OWNER)
    expect(view.vouched).toBe(true)
    expect(view.signUps.map((s) => s.platform.id).sort()).toEqual(['nimbus', 'quill'])
    expect(view.signUps.every((s) => s.verifiedBy === 'pass')).toBe(true)
    expect(JSON.stringify(view)).not.toMatch(/[0-9a-f]{64}/)
  })

  it('shows nothing vouched once the pass is revoked', async () => {
    const t = await setup()
    await t.registerAgent('995')
    await t.approve((await t.verifier.openSetupSession('995'))!.id)
    await t.verifier.revokePass('995')
    expect((await t.verifier.ownerView('995', OWNER)).vouched).toBe(false)
  })
})

describe('a session opened before the owner vouched', () => {
  it('resolves through the pass the next time the platform checks it', async () => {
    const t = await setup()
    await t.registerAgent('995')
    const early = await t.signUp('quill', '995')
    expect(early.status).toBe('pending')
    await t.approve((await t.verifier.openSetupSession('995'))!.id)
    const later = await t.verifier.getSession('quill', early.id)
    expect(later).toMatchObject({ status: 'verified', verifiedBy: 'pass', approvalUrl: null })
    expect(later.identifier).toMatch(/^[0-9a-f]{64}$/)
  })
})
