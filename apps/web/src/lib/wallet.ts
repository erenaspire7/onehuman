// The Concordium Browser Wallet: asking it for an ID proof, and for contract transactions.
import { detectConcordiumProvider, type WalletApi } from '@concordium/browser-wallet-api-helpers'
import { Buffer } from 'buffer'
import {
  AccountAddress,
  AccountTransactionType,
  CcdAmount,
  ConcordiumGRPCClient,
  ContractAddress,
  Energy,
  ModuleReference,
  ReceiveName,
  Transaction,
  TransactionHash,
  VerificationRequestV1,
} from '@concordium/web-sdk'

export const WALLET_INSTALL_URL =
  'https://chromewebstore.google.com/detail/concordium-wallet/mnnkpffndmickbiakofclnpoiajlegmg'

export class WalletError extends Error {
  constructor(
    readonly code: 'no_wallet' | 'declined' | 'wrong_account' | 'failed' | 'unsupported',
    message: string,
  ) {
    super(message)
  }
}

/** Finds the wallet extension, or throws no_wallet after a short wait. */
export async function wallet(): Promise<WalletApi> {
  try {
    return await detectConcordiumProvider(2500)
  } catch {
    throw new WalletError(
      'no_wallet',
      'The Concordium Wallet extension was not found in this browser.',
    )
  }
}

const declined = (error: unknown) =>
  /reject|cancel|denied|closed/i.test(String((error as Error)?.message ?? error))

/** Asks the wallet to prove the identity in the request, and returns the presentation as JSON. */
export async function requestProof(requestJson: unknown): Promise<unknown> {
  const provider = await wallet()
  await provider.requestAccounts()
  const request = VerificationRequestV1.fromJSON(requestJson as VerificationRequestV1.JSON)
  try {
    const presentation = await provider.requestVerifiablePresentationV1(request)
    return JSON.parse(JSON.stringify(presentation))
  } catch (error) {
    if (declined(error))
      throw new WalletError('declined', 'You declined in the wallet. Nothing was shared.')
    throw new WalletError('failed', String((error as Error)?.message ?? error))
  }
}

/** The account selected in the wallet, after asking to connect. */
export async function selectedAccount(): Promise<string | null> {
  const provider = await wallet()
  const accounts = await provider.requestAccounts()
  return (await provider.getMostRecentlySelectedAccount()) ?? accounts[0] ?? null
}

export interface ContractCall {
  contractAddress: { index: number; subindex: number }
  receiveName: string
  parameterJson: unknown
  suggestedEnergy: number
}

/** Sends a contract update from the owner's account and waits for it to finalise. */
export async function sendContractCall(
  sender: string,
  call: ContractCall,
  moduleRef: string,
): Promise<void> {
  const provider = await wallet()
  const grpc = new ConcordiumGRPCClient(await provider.grpcTransport)
  const schema = await grpc.getEmbeddedSchema(ModuleReference.fromHexString(moduleRef))
  if (!schema) throw new WalletError('failed', 'The Agent Registry contract has no schema.')
  const bytes = new Uint8Array(schema.buffer)
  let hash: string
  try {
    hash = await provider.sendTransaction(
      sender,
      AccountTransactionType.Update,
      {
        amount: CcdAmount.zero(),
        address: ContractAddress.create(call.contractAddress.index, call.contractAddress.subindex),
        receiveName: ReceiveName.fromString(call.receiveName),
        maxContractExecutionEnergy: Energy.create(call.suggestedEnergy),
      },
      call.parameterJson as never,
      { type: 'module', value: btoa(String.fromCharCode(...bytes)) },
    )
  } catch (error) {
    if (declined(error))
      throw new WalletError('declined', 'You declined the transaction in the wallet.')
    throw new WalletError('failed', String((error as Error)?.message ?? error))
  }
  const outcome = await grpc.waitForTransactionFinalization(
    TransactionHash.fromHexString(hash),
    180_000,
  )
  const summary = outcome.summary as { type?: string; transactionType?: string } | null
  if (summary?.type === 'accountTransaction' && summary.transactionType === 'failed') {
    throw new WalletError('failed', 'The Agent Registry rejected the transaction.')
  }
}

/**
 * Signs and sends a transaction OneHuman built and sponsored (it pays the fee), then waits for it
 * to finalise. Throws WalletError 'unsupported' when the wallet can't take sponsored transactions.
 */
export async function sendSponsored(
  sender: string,
  transactionJson: string,
  schemaBase64: string,
): Promise<void> {
  const provider = await wallet()
  if (typeof provider.sendSponsoredTransaction !== 'function') {
    throw new WalletError('unsupported', 'This wallet version can’t take sponsored transactions.')
  }
  const grpc = new ConcordiumGRPCClient(await provider.grpcTransport)
  const transaction = Transaction.fromJSONString(transactionJson, Transaction.signableFromJSON)
  let hash: string
  try {
    // The wallet takes the module schema as a Node-style Buffer.
    hash = await provider.sendSponsoredTransaction(sender, transaction as never, {
      type: 'ModuleSchema',
      value: Buffer.from(schemaBase64, 'base64'),
    })
  } catch (error) {
    if (declined(error))
      throw new WalletError('declined', 'You declined the transaction in the wallet.')
    throw new WalletError('failed', String((error as Error)?.message ?? error))
  }
  const outcome = await grpc.waitForTransactionFinalization(
    TransactionHash.fromHexString(hash),
    180_000,
  )
  const summary = outcome.summary as { type?: string; transactionType?: string } | null
  if (summary?.type === 'accountTransaction' && summary.transactionType === 'failed') {
    throw new WalletError('failed', 'The Agent Registry rejected the transaction.')
  }
}

/** Signs OneHuman's sign-in message with the selected account, for the My assistant page. */
export async function signInMessage(
  message: (account: string) => Promise<string>,
): Promise<{ account: string; message: string; signature: unknown }> {
  const provider = await wallet()
  const accounts = await provider.requestAccounts()
  const account = (await provider.getMostRecentlySelectedAccount()) ?? accounts[0]
  if (!account) throw new WalletError('failed', 'Select an account in your wallet and try again.')
  const text = await message(account)
  try {
    return { account, message: text, signature: await provider.signMessage(account, text) }
  } catch (error) {
    if (declined(error)) throw new WalletError('declined', 'You declined in the wallet.')
    throw new WalletError('failed', String((error as Error)?.message ?? error))
  }
}

/** Sends CCD from the selected account (a budget deposit) and returns the transaction hash. */
export async function sendCcd(sender: string, to: string, microCcd: bigint): Promise<string> {
  const provider = await wallet()
  try {
    return await provider.sendTransaction(sender, AccountTransactionType.Transfer, {
      amount: CcdAmount.fromMicroCcd(microCcd),
      toAddress: AccountAddress.fromBase58(to),
    })
  } catch (error) {
    if (declined(error)) throw new WalletError('declined', 'You declined in the wallet.')
    throw new WalletError('failed', String((error as Error)?.message ?? error))
  }
}
