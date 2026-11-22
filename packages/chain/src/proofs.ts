// Concordium ID proofs: what OneHuman asks the wallet for, how the request is anchored on chain,
// and how the wallet's answer is checked.
//
// OneHuman asks for an account-based proof that reveals the ID document number and issuer.
// Account-based matters: the proof then names a Concordium account, which must be the account
// that owns the agent, so the human approving is the agent's accountable owner.
import {
  AccountAddress,
  type AccountSigner,
  type ConcordiumGRPCClient,
  CredentialRegistrationId,
  CredentialStatus,
  IdentityProviderDID,
  VerifiablePresentationV1,
  VerificationRequestV1,
} from '@concordium/web-sdk'
import { fromHex, toHex, type RevealedDocument } from '@onehuman/core'
import type { NetworkName } from './registry.ts'

const sdkNetwork = (network: NetworkName) => (network === 'mainnet' ? 'Mainnet' : 'Testnet')

export interface RequestContext {
  /** 32 random bytes as hex, fresh for every request. */
  nonce: string
  /** OneHuman's session id, so a proof can't be moved to another session. */
  connectionId: string
  /** Where the request comes from, such as https://onehuman.example. */
  resourceId: string
  /** Shown to the person in wallets that display it. */
  purpose: string
}

export function identityClaims(network: NetworkName, identityProviders: number[]) {
  if (identityProviders.length === 0) throw new Error('At least one identity provider is required.')
  const issuers = identityProviders.map(
    (index) => new IdentityProviderDID(sdkNetwork(network), index),
  )
  return VerificationRequestV1.claimsBuilder()
    .addAccountClaims(issuers, (build) => {
      build.revealAttribute('idDocNo')
      build.revealAttribute('idDocIssuer')
    })
    .getClaims()
}

export function requestContext({ nonce, connectionId, resourceId, purpose }: RequestContext) {
  const nonceBytes = fromHex(nonce)
  if (nonceBytes?.length !== 32) throw new Error('The nonce must be 32 bytes of hex.')
  return {
    given: [
      { label: 'Nonce' as const, context: nonceBytes },
      { label: 'ConnectionID' as const, context: connectionId },
      { label: 'ResourceID' as const, context: resourceId },
      { label: 'ContextString' as const, context: purpose },
    ],
    // The wallet fills in the block it proved against, which pins the proof to chain state.
    requested: ['BlockHash' as const],
  }
}

export type PresentationFailure =
  | 'malformed'
  | 'invalid_proof'
  | 'context_mismatch'
  | 'wrong_claims'
  | 'issuer_not_allowed'
  | 'credential_not_active'
  | 'account_not_found'

export type PresentationResult =
  | { ok: true; account: string; document: RevealedDocument; identityProvider: number }
  | { ok: false; reason: PresentationFailure; detail?: string }

const fail = (reason: PresentationFailure, detail?: string): PresentationResult => ({
  ok: false,
  reason,
  detail,
})

function givenValue(given: { label: string; context: unknown }[], label: string): string | null {
  const entry = given.find((g) => g.label === label)
  if (!entry) return null
  if (typeof entry.context === 'string') return entry.context
  if (entry.context instanceof Uint8Array) return toHex(entry.context)
  return null
}

const DID_CREDENTIAL = /^did:ccd:(testnet|mainnet):cred:([0-9a-f]{96})$/
const DID_ISSUER = /^did:ccd:(testnet|mainnet):idp:([0-9]+)$/

export interface ProofChecker {
  /** Checks a wallet's presentation against the request OneHuman issued for this session. */
  checkPresentation(
    presentationJson: unknown,
    expected: RequestContext,
  ): Promise<PresentationResult>
  /** Creates a verification request and anchors it on chain, as the wallet requires. */
  anchorRequest(context: RequestContext): Promise<VerificationRequestV1.JSON>
}

export function createProofChecker({
  grpc,
  network,
  identityProviders,
  anchor,
}: {
  grpc: ConcordiumGRPCClient
  network: NetworkName
  identityProviders: number[]
  /** The account that pays for anchors. Only needed to issue requests. */
  anchor?: { account: string; signer: AccountSigner }
}): ProofChecker {
  // Anchors from one account must go out one at a time, or they race for the same nonce.
  let anchoring: Promise<unknown> = Promise.resolve()

  return {
    async anchorRequest(context) {
      if (!anchor) throw new Error('No anchor account is configured.')
      const run = anchoring.then(async () => {
        const sender = AccountAddress.fromBase58(anchor.account)
        const { nonce } = await grpc.getNextAccountNonce(sender)
        const request = await VerificationRequestV1.createAndAnchor(
          grpc,
          { sender, sequenceNumber: nonce, signer: anchor.signer },
          requestContext(context),
          identityClaims(network, identityProviders),
        )
        await grpc.waitForTransactionFinalization(request.transactionRef, 120_000)
        return request.toJSON()
      })
      anchoring = run.catch(() => undefined)
      return run
    },

    async checkPresentation(presentationJson, expected) {
      let presentation: VerifiablePresentationV1.Type
      try {
        presentation = VerifiablePresentationV1.fromJSON(
          presentationJson as VerifiablePresentationV1.JSON,
        )
      } catch (error) {
        return fail('malformed', String(error))
      }

      // Cheap checks first: is this an answer to the request we issued?
      const given = presentation.presentationContext.given
      if (
        givenValue(given, 'Nonce') !== expected.nonce.toLowerCase() ||
        givenValue(given, 'ConnectionID') !== expected.connectionId ||
        givenValue(given, 'ResourceID') !== expected.resourceId
      ) {
        return fail('context_mismatch')
      }
      if (!presentation.presentationContext.requested.some((r) => r.label === 'BlockHash')) {
        return fail('context_mismatch', 'missing block hash')
      }

      let verified
      try {
        verified = await VerifiablePresentationV1.verifyWithNode(
          presentation,
          grpc,
          sdkNetwork(network),
        )
      } catch (error) {
        return fail('invalid_proof', String(error))
      }
      if (verified.type !== 'success') return fail('invalid_proof', String(verified.error))

      const claims = verified.result.request.subjectClaims
      const claim = claims[0]
      if (claims.length !== 1 || !claim || !VerifiablePresentationV1.isAccountClaims(claim)) {
        return fail('wrong_claims', 'expected one account-based claim')
      }
      const issuerMatch = DID_ISSUER.exec(claim.issuer)
      const credentialMatch = DID_CREDENTIAL.exec(claim.id)
      if (
        !issuerMatch ||
        !credentialMatch ||
        issuerMatch[1] !== network ||
        credentialMatch[1] !== network
      ) {
        return fail('wrong_claims', 'unexpected network or identifiers')
      }
      const identityProvider = Number(issuerMatch[2])
      if (!identityProviders.includes(identityProvider)) return fail('issuer_not_allowed')

      const revealed = new Map<string, string>()
      for (const statement of claim.statement) {
        if (statement.type === 'AttributeValue') {
          revealed.set(String(statement.attributeTag), String(statement.attributeValue))
        }
      }
      const documentNumber = revealed.get('idDocNo')
      const issuer = revealed.get('idDocIssuer')
      if (claim.statement.length !== 2 || !documentNumber || !issuer) {
        return fail('wrong_claims', 'expected exactly the document number and issuer')
      }

      if (verified.result.credentialsStatus[0] !== CredentialStatus.Active) {
        return fail('credential_not_active')
      }

      try {
        const info = await grpc.getAccountInfo(
          CredentialRegistrationId.fromHexString(credentialMatch[2] as string),
        )
        return {
          ok: true,
          account: AccountAddress.toBase58(info.accountAddress),
          document: { issuer, documentNumber },
          identityProvider,
        }
      } catch (error) {
        return fail('account_not_found', String(error))
      }
    },
  }
}
