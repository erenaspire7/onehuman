// x402 on Concordium: assistants pay platforms for more credits once a trial runs out, in CCD,
// within a spending cap their person sets. The payment is a V1 sponsored transfer (the "exact"
// scheme of @x402/concordium): the payer signs, and OneHuman's facilitator adds the sponsor
// signature, pays the fee and submits it.
//
// @x402/concordium's facilitator and server schemes run here as they are. Its client and its
// default facilitator signer use Node's gRPC, which Workers can't run, so the signer below and the
// payer scheme speak gRPC-web over fetch instead, building exactly the payload the client builds.
import {
  AccountAddress,
  type AccountSigner,
  CcdAmount,
  type ConcordiumGRPCClient,
  Transaction,
  TransactionExpiry,
  TransactionHash,
} from '@concordium/web-sdk'
import { ExactConcordiumScheme as FacilitatorScheme } from '@x402/concordium/exact/facilitator'
import { ExactConcordiumScheme as ServerScheme } from '@x402/concordium/exact/server'
import { x402Client } from '@x402/core/client'
import { x402Facilitator } from '@x402/core/facilitator'
import {
  x402HTTPResourceServer,
  x402ResourceServer,
  type FacilitatorClient,
} from '@x402/core/server'
import type { Network, PaymentRequirements, SchemeNetworkClient } from '@x402/core/types'
import { wrapFetchWithPayment } from '@x402/fetch'
import type { Context, MiddlewareHandler } from 'hono'

/** Concordium testnet, as x402 names networks (CAIP-2). */
export const TESTNET: Network = 'ccd:4221332d34e1694168c2a0c0b3fd0f27'

/** What a top-up costs and buys: 0.5 CCD for 100 credits, the size of the small trial. */
export const TOP_UP = { microCcd: '500000', credits: 100 } as const

interface ChainAccount {
  account: string
  signer: AccountSigner
}

// Transaction JSON as @x402/concordium's client sends it: bigints become numbers when they fit
// safely, strings otherwise.
const jsonSafe = (value: unknown): unknown => {
  if (typeof value === 'bigint')
    return value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)
      ? value.toString()
      : Number(value)
  if (Array.isArray(value)) return value.map(jsonSafe)
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, jsonSafe(v)]))
  return value
}

/** The facilitator's chain access, over gRPC-web. */
function facilitatorSigner(grpc: ConcordiumGRPCClient, sponsor: ChainAccount, network: Network) {
  return {
    getAddress: () => sponsor.account,
    getNetwork: () => network,
    getAccountInfo: (address: string) => grpc.getAccountInfo(AccountAddress.fromBase58(address)),
    async addSponsorSignature(tx: unknown) {
      const signable = Transaction.signableFromJSON(tx)
      return Transaction.toJSON(await Transaction.sponsor(signable as never, sponsor.signer))
    },
    async submitTransaction(signed: unknown) {
      const signable = Transaction.signableFromJSON(signed)
      const hash = await grpc.sendTransaction(Transaction.finalize(signable))
      return TransactionHash.toHexString(hash)
    },
    async waitForFinalization(txHash: string, timeoutMs = 60_000) {
      const outcome = await grpc.waitForTransactionFinalization(
        TransactionHash.fromHexString(txHash),
        timeoutMs,
      )
      const summary = outcome.summary as {
        type?: string
        transactionType?: string
        sender?: unknown
        transfer?: { to?: unknown; amount?: unknown }
      }
      const failed = summary.type === 'accountTransaction' && summary.transactionType === 'failed'
      return {
        txHash,
        status: failed ? ('failed' as const) : ('finalized' as const),
        sender: String(summary.sender ?? ''),
        recipient: summary.transfer?.to ? String(summary.transfer.to) : undefined,
        amount:
          summary.transfer?.amount && typeof summary.transfer.amount === 'object'
            ? String((summary.transfer.amount as { microCcdAmount: bigint }).microCcdAmount)
            : summary.transfer?.amount
              ? String(summary.transfer.amount)
              : undefined,
      }
    },
    getTokenBalance: async () => undefined,
    getTokenDecimals: async () => 6,
  }
}

/** The x402 facilitator, called in-process rather than over HTTP. */
export function createFacilitator(
  grpc: ConcordiumGRPCClient,
  sponsor: ChainAccount,
): FacilitatorClient {
  const facilitator = new x402Facilitator().register(
    TESTNET,
    new FacilitatorScheme({
      signer: facilitatorSigner(grpc, sponsor, TESTNET) as never,
      requireFinalization: true,
    }),
  )
  return {
    verify: (payload, requirements) => facilitator.verify(payload, requirements),
    settle: (payload, requirements) => facilitator.settle(payload, requirements),
    getSupported: async () => facilitator.getSupported() as never,
  }
}

/**
 * The paywall in front of a platform's POST /v1/credits. It settles the payment before the
 * handler runs, so credits are only ever granted for a payment that is final on chain.
 */
export function creditsPaywall(facilitator: FacilitatorClient, payTo: string): MiddlewareHandler {
  const server = new x402ResourceServer(facilitator).register(TESTNET, new ServerScheme())
  const http = new x402HTTPResourceServer(server, {
    'POST /v1/credits': {
      accepts: [
        {
          scheme: 'exact',
          network: TESTNET,
          payTo,
          price: { amount: TOP_UP.microCcd, asset: 'CCD' },
          maxTimeoutSeconds: 120,
        },
      ],
      description: `${TOP_UP.credits} more credits`,
      mimeType: 'application/json',
    },
  })
  let ready: Promise<void> | null = null

  return async (c: Context, next) => {
    ready ??= http.initialize().catch((error) => {
      ready = null
      throw error
    })
    await ready
    const adapter = {
      getHeader: (name: string) => c.req.header(name),
      getMethod: () => c.req.method,
      getPath: () => c.req.path,
      getUrl: () => c.req.url,
      getAcceptHeader: () => c.req.header('Accept') ?? '',
      getUserAgent: () => c.req.header('User-Agent') ?? '',
      getQueryParams: () => ({}),
      getQueryParam: () => undefined,
      getBody: async () => undefined,
    }
    const context = {
      adapter,
      path: c.req.path,
      method: c.req.method,
      paymentHeader: c.req.header('payment-signature') ?? c.req.header('x-payment'),
    }
    const result = await http.processHTTPRequest(context as never)
    if (result.type === 'no-payment-required') return next()
    if (result.type === 'payment-error') {
      for (const [k, v] of Object.entries(result.response.headers)) c.header(k, v)
      return c.json((result.response.body ?? {}) as object, result.response.status as 402)
    }
    const settled = await http.processSettlement(
      result.paymentPayload,
      result.paymentRequirements,
      result.declaredExtensions,
    )
    if (!settled.success) {
      for (const [k, v] of Object.entries(settled.response.headers)) c.header(k, v)
      return c.json((settled.response.body ?? {}) as object, settled.response.status as 402)
    }
    // The handler sees the settled transaction, to record it.
    c.set('payment' as never, settled as never)
    await next()
    for (const [k, v] of Object.entries(settled.headers)) c.res.headers.set(k, v)
  }
}

/**
 * The payer side of the exact scheme: a CCD transfer naming the facilitator as sponsor, signed as
 * sender. The same payload @x402/concordium's client builds, over gRPC-web.
 */
function payerScheme(grpc: ConcordiumGRPCClient, payer: ChainAccount): SchemeNetworkClient {
  return {
    scheme: 'exact',
    async createPaymentPayload(x402Version: number, requirements: PaymentRequirements) {
      const feePayer = requirements.extra?.feePayer
      if (typeof feePayer !== 'string') throw new Error('The platform named no fee payer.')
      if (requirements.asset && requirements.asset.toUpperCase() !== 'CCD')
        throw new Error(`Only CCD payments are supported, not ${requirements.asset}.`)
      const sender = AccountAddress.fromBase58(payer.account)
      const { nonce } = await grpc.getNextAccountNonce(sender)
      const now = Math.floor(Date.now() / 1000)
      const signable = Transaction.transfer({
        amount: CcdAmount.fromMicroCcd(BigInt(requirements.amount)),
        toAddress: AccountAddress.fromBase58(requirements.payTo),
      })
        .addMetadata({
          sender,
          nonce,
          expiry: TransactionExpiry.fromEpochSeconds(now + requirements.maxTimeoutSeconds - 5),
        })
        .addSponsor(AccountAddress.fromBase58(feePayer))
        .build()
      const signed = await Transaction.sign(signable, payer.signer)
      return {
        x402Version,
        payload: { signedTransaction: jsonSafe(Transaction.toJSON(signed)) },
      }
    },
  }
}

/** A fetch that pays x402 challenges from the payer's account. */
export function payingFetch(
  fetchImpl: typeof fetch,
  grpc: ConcordiumGRPCClient,
  payer: ChainAccount,
): typeof fetch {
  // CCD isn't one of x402's default assets, so allow it explicitly, capped at one top-up a payment.
  const client = x402Client.fromConfig({
    schemes: [{ network: TESTNET, client: payerScheme(grpc, payer) }],
    spendControls: {
      allowedAssets: [{ network: TESTNET, asset: 'CCD', maxAmountPerPayment: TOP_UP.microCcd }],
    },
  })
  return wrapFetchWithPayment(fetchImpl, client) as typeof fetch
}
